# Edit by FRZ · Website Booking (Netlify + Google Apps Script)

Website statis (tanpa build step) + 1 Netlify Function + Google Apps Script yang nyimpen order ke Google Sheets.

```
Klien isi form  ->  /api/submit (Netlify Function)  ->  Google Apps Script  ->  Google Sheet "Orders"
                                                                          ->  Drive (PDF brief)
                ->  halaman Konfirmasi Brief  ->  WhatsApp admin (pesan form udah keisi)
```

## Isi folder

| File | Fungsi |
|---|---|
| `index.html`, `app.js`, `app.css` | Website (halaman utama + form) |
| `sukses/index.html` | Halaman Konfirmasi Brief |
| `logo-dark.png`, `hero-poster.jpg`, `layanan/` | Gambar & poster video |
| `video/` | Video hero + 3 kartu layanan (MP4, total ~4 MB) |
| `netlify.toml` | Setting Netlify: publish folder ini, functions, redirect `/api/*` |
| `netlify/functions/submit.js` | Terima form, validasi ulang, teruskan ke Apps Script |
| `gas/Code.gs` | Kode Google Apps Script (tempel ke Apps Script) |
| `gas/appsscript.json` | Manifest Apps Script (zona waktu Asia/Jakarta) |

## Langkah 1: Siapin Google Sheet + Apps Script

1. Buka sheets.google.com, bikin spreadsheet baru, kasih nama misalnya **Edit by FRZ · Orders**.
2. Menu **Extensions → Apps Script**.
3. Hapus isi `Code.gs` bawaan, tempel semua isi `gas/Code.gs`, klik ikon simpan.
4. Klik ikon roda gigi **Project Settings**, set **Time zone** ke `(GMT+07:00) Jakarta`.
5. Di dropdown fungsi (atas), pilih **setupWorkspace**, klik **Run**.
   - Pertama kali, Google minta izin. Klik **Review permissions**, pilih akun lo. Kalau muncul "Google hasn't verified this app", klik **Advanced → Go to ... (unsafe)**. Ini aman, karena script-nya punya lo sendiri.
6. Setelah selesai, muncul pesan berisi **API_SECRET_KEY**. **Salin dan simpan.** Kalau lupa, jalankan fungsi `showSecretKey`.
   - Yang otomatis dibuat: tab **Orders**, folder Drive **Edit by FRZ - Brief PDF Klien** & **Edit by FRZ - PDF Invoices**, dan Google Docs **Edit by FRZ - Template Invoice**.
7. Klik **Deploy → New deployment**:
   - Select type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Klik **Deploy**, lalu salin **Web app URL** (berakhiran `/exec`).
8. Tes: buka URL `/exec` itu di browser. Harus muncul `{"ok":true,"service":"Edit by FRZ booking",...}`.

> Kalau nanti `Code.gs` diubah, deploy ulang lewat **Deploy → Manage deployments → Edit (pensil) → Version: New version → Deploy**, supaya URL-nya tetap sama.

## Langkah 2: Upload ke GitHub

1. Bikin repo baru di github.com (boleh private), misalnya `editbyfrz-booking`.
2. Klik **uploading an existing file**, drag semua isi folder ini (bukan folder luarnya), lalu **Commit changes**.

## Langkah 3: Sambungin ke Netlify

1. Login netlify.com pakai GitHub, klik **Add new project → Import an existing project → GitHub**, pilih repo-nya.
2. Build command: **kosongin**. Publish directory: `.` (udah diatur `netlify.toml`).
3. Klik **Deploy**.
4. Buka **Project configuration → Environment variables**, tambahin:
   - `GAS_WEBHOOK_URL` = Web app URL dari langkah 1.7
   - `API_SECRET_KEY` = kunci dari langkah 1.6
5. Buka **Deploys → Trigger deploy → Deploy project** supaya env-nya kepakai.
6. Tes: isi form di website lo. Baris baru harus muncul di tab **Orders** dengan status **Pending Review**, dan WhatsApp kebuka dengan pesan form udah keisi.

## Pakai sehari-hari

- **Order baru** masuk otomatis ke tab Orders (status `Pending Review`). Kalau klien upload PDF, link-nya ada di kolom **Link Brief PDF**.
- **Status** bisa dipilih dari dropdown: Pending Review, Confirmed, In Progress, Revisi, Done, Invoiced, Cancelled.
- **Harga Deal** dan **Cost / Pengeluaran** lo isi manual. **Net Profit** kehitung otomatis (`=M-N`), format Rupiah.
- **Bikin invoice:** klik salah satu baris order, menu **Invoice Tools → Generate PDF Invoice (Baris Terpilih)**. PDF masuk folder **Edit by FRZ - PDF Invoices**, link-nya ditempel di kolom **Link PDF Invoice**, dan status jadi **Invoiced**. (Harga Deal wajib diisi dulu.)
- **Ubah tampilan invoice:** edit Google Docs **Edit by FRZ - Template Invoice**. Placeholder yang bisa dipakai:
  `{{NO_INVOICE}}` `{{TANGGAL_INVOICE}}` `{{TANGGAL_ORDER}}` `{{STATUS}}` `{{NAMA_KLIEN}}` `{{NO_WA}}` `{{JENIS_LAYANAN}}` `{{JUMLAH_VIDEO}}` `{{DURASI}}` `{{TARGET_DEADLINE}}` `{{HARGA_DEAL}}` `{{BRIEF}}`

## Keamanan

- `API_SECRET_KEY` cuma disimpan di Netlify (env) dan Apps Script (Script Properties), nggak pernah dikirim ke browser.
- Apps Script nolak request yang nggak bawa kunci yang benar.
- Teks dari form yang diawali `=`, `+`, `-`, `@` disimpan sebagai teks biasa, jadi nggak bisa jadi rumus berbahaya di Sheet.
- PDF dibatasi 3 MB (dicek di browser, di Netlify Function, dan di Apps Script).

## Batasan & catatan

- WhatsApp admin: `62881080582666`. Mau ganti, cari `62881080582666` di `app.js`, ganti, lalu commit.
- Netlify plan gratis: tiap commit = 1 deploy = 15 kredit (jatah 300/bulan). Kumpulin editan, baru commit sekali.
- Ganti video hero/layanan: upload MP4 baru ke folder `video/` dengan nama yang sama (`hero.mp4`, `short-form.mp4`, `long-form.mp4`, `shoot-edit.mp4`), lalu commit. Usahakan tiap file di bawah ~3 MB.
