// Netlify Function: POST /api/submit
// Terima data form booking Edit by FRZ, validasi ulang, lalu teruskan ke Google Apps Script.
//
// Environment variables (Netlify > Site configuration > Environment variables):
//   GAS_WEBHOOK_URL  : URL Web App Google Apps Script (berakhiran /exec)
//   API_SECRET_KEY   : kunci rahasia, harus sama dengan yang disimpan di Apps Script

const SERVICES = [
  "Short-form Video (Reels / TikTok / Shorts)",
  "Long-form Video (YouTube)",
  "Shoot & Edit",
  "Custom",
];
const DURATIONS = ["< 1 menit", "1–3 menit", "3–5 menit", "5–10 menit", "> 10 menit"];
const SHOOT_AND_EDIT = "Shoot & Edit";
const MAX_PDF_BYTES = 3 * 1024 * 1024; // 3 MB

const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function json(statusCode, body) {
  return { statusCode, headers: HEADERS, body: JSON.stringify(body) };
}

function str(v) {
  return typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
}

function normalizeWa(v) {
  let d = str(v).replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  if (d.startsWith("8")) d = "62" + d;
  return d;
}

function isDriveUrl(v) {
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return u.hostname === "drive.google.com" || u.hostname.endsWith(".drive.google.com");
  } catch {
    return false;
  }
}

/** Ukuran asli (byte) dari string base64. */
function base64Bytes(b64) {
  const clean = b64.replace(/\s/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

function validate(d) {
  const errors = {};

  if (!d.nama) errors.nama = "Nama klien / brand wajib diisi.";

  if (!d.whatsapp) errors.whatsapp = "Nomor WhatsApp wajib diisi.";
  else if (!/^62\d{8,13}$/.test(d.whatsapp)) errors.whatsapp = "Nomor WhatsApp belum valid.";

  if (!SERVICES.includes(d.layanan)) errors.layanan = "Jenis layanan tidak dikenal.";

  const n = Number(d.jumlah);
  if (!Number.isInteger(n) || n < 1) errors.jumlah = "Jumlah video minimal 1.";

  if (!DURATIONS.includes(d.durasi)) errors.durasi = "Durasi tidak dikenal.";

  if (!d.deadline) errors.deadline = "Target deadline wajib diisi.";
  else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(d.deadline)) errors.deadline = "Format deadline tidak valid.";

  if (!d.referensi) errors.referensi = 'Link referensi wajib diisi (boleh "-").';

  if (!d.brief && !d.pdf) errors.brief = "Isi brief singkat atau upload PDF brief.";

  if (d.layanan !== SHOOT_AND_EDIT) {
    if (!d.gdrive) errors.gdrive = "Link Google Drive wajib untuk layanan ini.";
    else if (!isDriveUrl(d.gdrive)) errors.gdrive = "Link harus dari drive.google.com.";
  } else if (d.gdrive && !isDriveUrl(d.gdrive)) {
    errors.gdrive = "Link harus dari drive.google.com.";
  }

  if (d.pdf) {
    const name = str(d.pdf.name);
    const type = str(d.pdf.type);
    if (!name.toLowerCase().endsWith(".pdf") && type !== "application/pdf") errors.pdf = "File brief harus PDF.";
  }

  return errors;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { ...json(405, { ok: false, error: "Method not allowed. Gunakan POST." }), headers: { ...HEADERS, Allow: "POST" } };
  }

  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : event.body || "";
    body = JSON.parse(raw);
  } catch {
    return json(400, { ok: false, error: "Body harus berupa JSON yang valid." });
  }
  if (!body || typeof body !== "object") {
    return json(400, { ok: false, error: "Body harus berupa objek JSON." });
  }

  // Normalisasi field
  const pdfIn = body.pdf && typeof body.pdf === "object" && typeof body.pdf.base64 === "string" && body.pdf.base64.length > 0 ? body.pdf : null;
  const data = {
    nama: str(body.nama),
    whatsapp: normalizeWa(body.whatsapp),
    layanan: str(body.layanan),
    jumlah: Number(body.jumlah),
    durasi: str(body.durasi),
    deadline: str(body.deadline),
    brief: str(body.brief),
    referensi: str(body.referensi),
    gdrive: str(body.gdrive),
    pdf: pdfIn
      ? {
          name: str(pdfIn.name) || "brief.pdf",
          type: str(pdfIn.type) || "application/pdf",
          base64: pdfIn.base64.replace(/^data:[^,]+,/, ""),
        }
      : null,
  };

  // Batas ukuran PDF: 3 MB
  if (data.pdf && base64Bytes(data.pdf.base64) > MAX_PDF_BYTES) {
    return json(413, { ok: false, error: "Ukuran PDF maksimal 3 MB.", fields: { pdf: "Ukuran PDF maksimal 3 MB." } });
  }

  const errors = validate(data);
  if (Object.keys(errors).length > 0) {
    return json(422, { ok: false, error: "Data form belum lengkap atau tidak valid.", fields: errors });
  }

  const webhook = process.env.GAS_WEBHOOK_URL;
  const secretKey = process.env.API_SECRET_KEY;
  if (!webhook || !secretKey) {
    console.error("[submit] GAS_WEBHOOK_URL atau API_SECRET_KEY belum diisi di Netlify.");
    return json(500, { ok: false, error: "Server belum dikonfigurasi. Hubungi admin lewat WhatsApp." });
  }

  const payload = {
    ...data,
    secretKey,
    submittedAt: new Date().toISOString(),
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timer);

    const text = await res.text();
    let result = null;
    try {
      result = JSON.parse(text);
    } catch {
      result = null;
    }

    if (!res.ok || !result || result.ok !== true) {
      console.error("[submit] Apps Script menolak:", res.status, text.slice(0, 300));
      return json(502, { ok: false, error: (result && result.error) || "Gagal menyimpan brief. Coba lagi sebentar." });
    }

    return json(200, { ok: true });
  } catch (err) {
    console.error("[submit] Gagal menghubungi Apps Script:", err && err.message);
    return json(502, { ok: false, error: "Gagal menyimpan brief. Coba lagi sebentar." });
  }
};
