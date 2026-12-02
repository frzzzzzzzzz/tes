/**
 * Edit by FRZ · Google Apps Script backend
 *
 * Cara pakai singkat (lengkapnya di README.md):
 * 1. Buat Google Sheet baru > Extensions > Apps Script > tempel file ini.
 * 2. Jalankan setupWorkspace() sekali (izinkan akses). Catat API_SECRET_KEY yang muncul.
 * 3. Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * 4. Isi GAS_WEBHOOK_URL (URL /exec) dan API_SECRET_KEY di Netlify.
 */

// ===================== KONFIGURASI =====================

var SHEET_NAME = 'Orders';

var HEADERS = [
  'Tanggal Form Dikirim', // A
  'Nama Klien',           // B
  'No WA',                // C
  'Jenis Layanan',        // D
  'Jumlah Video',         // E
  'Durasi',               // F
  'Target Deadline',      // G
  'Brief Singkat',        // H
  'Link Brief PDF',       // I
  'Link Referensi',       // J
  'Link GDrive Footage',  // K
  'Status',               // L
  'Harga Deal',           // M
  'Cost / Pengeluaran',   // N
  'Net Profit',           // O
  'Link PDF Invoice'      // P
];

// Nomor kolom (1-based) biar gampang dibaca
var COL = {
  TANGGAL: 1, NAMA: 2, WA: 3, LAYANAN: 4, JUMLAH: 5, DURASI: 6, DEADLINE: 7,
  BRIEF: 8, BRIEF_PDF: 9, REFERENSI: 10, GDRIVE: 11, STATUS: 12,
  HARGA: 13, COST: 14, PROFIT: 15, INVOICE: 16
};

var STATUS_LIST = ['Pending Review', 'Confirmed', 'In Progress', 'Revisi', 'Done', 'Invoiced', 'Cancelled'];

var FOLDER_BRIEF_NAME = 'Edit by FRZ - Brief PDF Klien';
var FOLDER_INVOICE_NAME = 'Edit by FRZ - PDF Invoices';
var TEMPLATE_NAME = 'Edit by FRZ - Template Invoice';

var RUPIAH_FORMAT = '"Rp" #,##0;-"Rp" #,##0;"Rp" 0';
var TIMEZONE = 'Asia/Jakarta';

var MAX_PDF_BYTES = 3 * 1024 * 1024;

var PROP = {
  SECRET: 'API_SECRET_KEY',
  SHEET_ID: 'SPREADSHEET_ID',
  FOLDER_BRIEF: 'FOLDER_BRIEF_ID',
  FOLDER_INVOICE: 'FOLDER_INVOICE_ID',
  TEMPLATE: 'TEMPLATE_INVOICE_ID'
};

// Data bisnis untuk invoice (ubah sesuai kebutuhan)
var BUSINESS = {
  name: 'Edit by FRZ',
  tagline: 'Video Editing & Production',
  whatsapp: '0881-0805-82666',
  instagram: '@editbyfrz'
};

// ===================== SETUP =====================

/**
 * Jalankan SEKALI dari editor Apps Script.
 * Membuat tab Orders, 2 folder Drive, template invoice, dan API secret key.
 * Aman dijalankan ulang: yang sudah ada tidak dibuat dobel.
 */
function setupWorkspace() {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Jalankan script ini dari Google Sheet (Extensions > Apps Script).');
  ss.setSpreadsheetTimeZone(TIMEZONE);
  props.setProperty(PROP.SHEET_ID, ss.getId());

  // 1) Tab Orders
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME, 0);
  }
  sheet.getRange(1, 1, 1, HEADERS.length)
    .setValues([HEADERS])
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#334a66')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 36);

  var widths = [150, 170, 130, 230, 90, 100, 160, 300, 180, 220, 220, 130, 130, 140, 130, 180];
  for (var i = 0; i < widths.length; i++) sheet.setColumnWidth(i + 1, widths[i]);

  var maxRows = sheet.getMaxRows();
  // Format Rupiah untuk 3 kolom keuangan (Harga Deal, Cost, Net Profit)
  sheet.getRange(2, COL.HARGA, maxRows - 1, 3).setNumberFormat(RUPIAH_FORMAT);
  // Format tanggal
  sheet.getRange(2, COL.TANGGAL, maxRows - 1, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  sheet.getRange(2, COL.DEADLINE, maxRows - 1, 1).setNumberFormat('ddd, dd mmm yyyy hh:mm');
  // No WA sebagai teks (biar angka 62 di depan nggak berubah)
  sheet.getRange(2, COL.WA, maxRows - 1, 1).setNumberFormat('@');
  sheet.getRange(2, COL.BRIEF, maxRows - 1, 1).setWrap(true);

  // Dropdown Status
  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(STATUS_LIST, true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(2, COL.STATUS, maxRows - 1, 1).setDataValidation(rule);

  // Hapus Sheet1 kosong bawaan kalau ada
  var def = ss.getSheetByName('Sheet1');
  if (def && def.getName() !== SHEET_NAME && def.getLastRow() === 0 && ss.getSheets().length > 1) {
    ss.deleteSheet(def);
  }

  // 2) Folder Drive
  var folderBrief = getOrCreateFolder_(props.getProperty(PROP.FOLDER_BRIEF), FOLDER_BRIEF_NAME);
  props.setProperty(PROP.FOLDER_BRIEF, folderBrief.getId());
  var folderInvoice = getOrCreateFolder_(props.getProperty(PROP.FOLDER_INVOICE), FOLDER_INVOICE_NAME);
  props.setProperty(PROP.FOLDER_INVOICE, folderInvoice.getId());

  // 3) Template invoice (Google Docs)
  var templateId = props.getProperty(PROP.TEMPLATE);
  var templateOk = false;
  if (templateId) {
    try {
      templateOk = !DriveApp.getFileById(templateId).isTrashed();
    } catch (err) {
      templateOk = false;
    }
  }
  if (!templateOk) {
    templateId = createInvoiceTemplate_();
    props.setProperty(PROP.TEMPLATE, templateId);
  }

  // 4) Secret key
  var secret = props.getProperty(PROP.SECRET);
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    props.setProperty(PROP.SECRET, secret);
  }

  var msg =
    'Setup selesai!\n\n' +
    'API_SECRET_KEY (salin ke Netlify):\n' + secret + '\n\n' +
    'Folder brief: ' + folderBrief.getUrl() + '\n' +
    'Folder invoice: ' + folderInvoice.getUrl() + '\n' +
    'Template invoice: https://docs.google.com/document/d/' + templateId + '/edit\n\n' +
    'Langkah berikutnya: Deploy > New deployment > Web app.';
  Logger.log(msg);
  try {
    SpreadsheetApp.getUi().alert('Edit by FRZ', msg, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (err) {
    // Dijalankan tanpa UI (mis. dari trigger): cukup cek Execution log.
  }
  return msg;
}

/** Tampilkan ulang API secret key (kalau lupa). */
function showSecretKey() {
  var secret = PropertiesService.getScriptProperties().getProperty(PROP.SECRET) || '(belum ada, jalankan setupWorkspace dulu)';
  Logger.log('API_SECRET_KEY: ' + secret);
  try {
    SpreadsheetApp.getUi().alert('API_SECRET_KEY', secret, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (err) {}
  return secret;
}

function getOrCreateFolder_(savedId, name) {
  if (savedId) {
    try {
      var f = DriveApp.getFolderById(savedId);
      if (!f.isTrashed()) return f;
    } catch (err) {}
  }
  var it = DriveApp.getFoldersByName(name);
  while (it.hasNext()) {
    var existing = it.next();
    if (!existing.isTrashed()) return existing;
  }
  return DriveApp.createFolder(name);
}

function createInvoiceTemplate_() {
  var doc = DocumentApp.create(TEMPLATE_NAME);
  var body = doc.getBody();
  body.clear();
  body.setMarginTop(48).setMarginBottom(48).setMarginLeft(56).setMarginRight(56);

  var title = body.appendParagraph(BUSINESS.name);
  title.setHeading(DocumentApp.ParagraphHeading.TITLE);
  title.editAsText().setForegroundColor('#334a66').setFontSize(28);
  body.appendParagraph(BUSINESS.tagline).editAsText().setForegroundColor('#5e6b7d').setFontSize(11);
  body.appendParagraph('WhatsApp ' + BUSINESS.whatsapp + '  ·  Instagram ' + BUSINESS.instagram)
    .editAsText().setForegroundColor('#5e6b7d').setFontSize(10);

  body.appendParagraph('');
  var h = body.appendParagraph('INVOICE');
  h.setHeading(DocumentApp.ParagraphHeading.HEADING1);
  h.editAsText().setForegroundColor('#16202e');

  var meta = body.appendTable([
    ['No. Invoice', '{{NO_INVOICE}}'],
    ['Tanggal Invoice', '{{TANGGAL_INVOICE}}'],
    ['Tanggal Order', '{{TANGGAL_ORDER}}'],
    ['Status', '{{STATUS}}']
  ]);
  styleTable_(meta, false);

  body.appendParagraph('');
  body.appendParagraph('Ditagihkan kepada').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  var client = body.appendTable([
    ['Nama Klien / Brand', '{{NAMA_KLIEN}}'],
    ['No. WhatsApp', '{{NO_WA}}']
  ]);
  styleTable_(client, false);

  body.appendParagraph('');
  body.appendParagraph('Rincian pekerjaan').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  var items = body.appendTable([
    ['Layanan', 'Jumlah', 'Durasi', 'Deadline', 'Harga'],
    ['{{JENIS_LAYANAN}}', '{{JUMLAH_VIDEO}} video', '{{DURASI}}', '{{TARGET_DEADLINE}}', '{{HARGA_DEAL}}']
  ]);
  styleTable_(items, true);

  body.appendParagraph('');
  var total = body.appendParagraph('Total: {{HARGA_DEAL}}');
  total.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
  total.editAsText().setBold(true).setFontSize(16).setForegroundColor('#334a66');

  body.appendParagraph('');
  body.appendParagraph('Catatan').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  body.appendParagraph('Brief: {{BRIEF}}').editAsText().setFontSize(10).setForegroundColor('#5e6b7d');
  body.appendParagraph('Pembayaran dikonfirmasi lewat WhatsApp ' + BUSINESS.whatsapp + '.')
    .editAsText().setFontSize(10).setForegroundColor('#5e6b7d');
  body.appendParagraph('');
  body.appendParagraph('Terima kasih sudah mempercayakan videomu ke ' + BUSINESS.name + '.')
    .editAsText().setItalic(true).setForegroundColor('#334a66');

  doc.saveAndClose();
  return doc.getId();
}

function styleTable_(table, hasHeader) {
  table.setBorderColor('#e1e6ed');
  for (var r = 0; r < table.getNumRows(); r++) {
    var row = table.getRow(r);
    for (var c = 0; c < row.getNumCells(); c++) {
      var cell = row.getCell(c);
      cell.setPaddingTop(6).setPaddingBottom(6).setPaddingLeft(8).setPaddingRight(8);
      cell.editAsText().setFontSize(10);
      if (hasHeader && r === 0) {
        cell.setBackgroundColor('#334a66');
        cell.editAsText().setForegroundColor('#ffffff').setBold(true);
      } else if (!hasHeader && c === 0) {
        cell.editAsText().setForegroundColor('#5e6b7d');
      }
    }
  }
}

// ===================== WEB APP: TERIMA FORM =====================

/**
 * Dipanggil oleh Netlify Function (netlify/functions/submit.js).
 * Body JSON: nama, whatsapp, layanan, jumlah, durasi, deadline, brief, referensi, gdrive,
 *            pdf ({ name, type, base64 } atau null), secretKey, submittedAt.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var data;
    try {
      data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      return jsonOut_({ ok: false, error: 'Body bukan JSON yang valid.' });
    }

    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty(PROP.SECRET);
    if (!secret || data.secretKey !== secret) {
      return jsonOut_({ ok: false, error: 'Unauthorized.' });
    }

    // Validasi minimal (validasi lengkap sudah di Netlify Function)
    var required = ['nama', 'whatsapp', 'layanan', 'jumlah', 'durasi', 'deadline', 'referensi'];
    for (var i = 0; i < required.length; i++) {
      var k = required[i];
      if (data[k] === undefined || data[k] === null || String(data[k]).trim() === '') {
        return jsonOut_({ ok: false, error: 'Field ' + k + ' wajib diisi.' });
      }
    }
    if (!String(data.brief || '').trim() && !data.pdf) {
      return jsonOut_({ ok: false, error: 'Brief atau PDF wajib diisi.' });
    }

    lock.waitLock(20000);

    var sheet = getOrdersSheet_();

    // Simpan PDF brief ke Drive
    var pdfUrl = '';
    if (data.pdf && data.pdf.base64) {
      var bytes = Utilities.base64Decode(String(data.pdf.base64).replace(/^data:[^,]+,/, ''));
      if (bytes.length > MAX_PDF_BYTES) {
        return jsonOut_({ ok: false, error: 'Ukuran PDF maksimal 3 MB.' });
      }
      var folder = getFolder_(PROP.FOLDER_BRIEF, FOLDER_BRIEF_NAME);
      var stamp = Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd-HHmm');
      var safeName = (stamp + ' - ' + data.nama + ' - ' + (data.pdf.name || 'brief.pdf')).replace(/[\\\/:*?"<>|]/g, '-');
      if (!/\.pdf$/i.test(safeName)) safeName += '.pdf';
      var blob = Utilities.newBlob(bytes, 'application/pdf', safeName);
      var file = folder.createFile(blob);
      pdfUrl = file.getUrl();
    }

    var row = sheet.getLastRow() + 1;
    var submitted = data.submittedAt ? new Date(data.submittedAt) : new Date();
    if (isNaN(submitted.getTime())) submitted = new Date();

    var values = [[
      submitted,                                   // A Tanggal Form Dikirim
      safe_(data.nama),                            // B Nama Klien
      "'" + String(data.whatsapp).replace(/[^\d]/g, ''), // C No WA (teks)
      safe_(data.layanan),                         // D Jenis Layanan
      Number(data.jumlah),                         // E Jumlah Video
      safe_(data.durasi),                          // F Durasi
      parseDeadline_(data.deadline),               // G Target Deadline
      safe_(data.brief || ''),                     // H Brief Singkat
      pdfUrl,                                      // I Link Brief PDF
      safe_(data.referensi),                       // J Link Referensi
      safe_(data.gdrive || ''),                    // K Link GDrive Footage
      'Pending Review',                            // L Status
      '',                                          // M Harga Deal
      '',                                          // N Cost / Pengeluaran
      '=M' + row + '-N' + row,                     // O Net Profit
      ''                                           // P Link PDF Invoice
    ]];
    sheet.getRange(row, 1, 1, HEADERS.length).setValues(values);
    sheet.getRange(row, COL.HARGA, 1, 3).setNumberFormat(RUPIAH_FORMAT);
    sheet.getRange(row, COL.TANGGAL).setNumberFormat('dd/mm/yyyy hh:mm');
    sheet.getRange(row, COL.DEADLINE).setNumberFormat('ddd, dd mmm yyyy hh:mm');
    SpreadsheetApp.flush();

    return jsonOut_({ ok: true, row: row });
  } catch (err) {
    console.error(err);
    return jsonOut_({ ok: false, error: 'Gagal menyimpan: ' + (err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/** Cek cepat dari browser: buka URL /exec, harus muncul {"ok":true,...}. */
function doGet() {
  return jsonOut_({ ok: true, service: 'Edit by FRZ booking', time: new Date().toISOString() });
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Cegah formula injection: teks yang diawali = + - @ diberi apostrof. */
function safe_(v) {
  var s = v === undefined || v === null ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** "2026-11-28T18:00" -> Date jam lokal Asia/Jakarta (zona waktu spreadsheet). */
function parseDeadline_(v) {
  var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return safe_(v);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

function getOrdersSheet_() {
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var id = props.getProperty(PROP.SHEET_ID);
  if (id) ss = SpreadsheetApp.openById(id);
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Spreadsheet tidak ditemukan. Jalankan setupWorkspace dulu.');
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Tab "' + SHEET_NAME + '" tidak ada. Jalankan setupWorkspace dulu.');
  return sheet;
}

function getFolder_(propKey, name) {
  var props = PropertiesService.getScriptProperties();
  var folder = getOrCreateFolder_(props.getProperty(propKey), name);
  props.setProperty(propKey, folder.getId());
  return folder;
}

// ===================== MENU INVOICE =====================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Invoice Tools')
    .addItem('Generate PDF Invoice (Baris Terpilih)', 'generateSelectedInvoice')
    .addSeparator()
    .addItem('Tampilkan API Secret Key', 'showSecretKey')
    .addToUi();
}

/**
 * Buat PDF invoice dari baris yang sedang dipilih di tab Orders.
 * Syarat: kolom Harga Deal sudah diisi.
 */
function generateSelectedInvoice() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getActiveSheet();

  if (sheet.getName() !== SHEET_NAME) {
    ui.alert('Pilih baris di tab "' + SHEET_NAME + '" dulu.');
    return;
  }
  var row = sheet.getActiveRange().getRow();
  if (row < 2) {
    ui.alert('Klik salah satu baris order (bukan baris judul), lalu jalankan lagi.');
    return;
  }

  var r = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  var display = sheet.getRange(row, 1, 1, HEADERS.length).getDisplayValues()[0];

  if (!r[COL.NAMA - 1]) {
    ui.alert('Baris ' + row + ' kosong.');
    return;
  }
  var harga = Number(r[COL.HARGA - 1]);
  if (!harga || harga <= 0) {
    ui.alert('Isi dulu kolom "Harga Deal" di baris ' + row + ' sebelum bikin invoice.');
    return;
  }
  if (r[COL.INVOICE - 1]) {
    var again = ui.alert('Baris ini sudah punya invoice. Buat ulang?', ui.ButtonSet.YES_NO);
    if (again !== ui.Button.YES) return;
  }

  var props = PropertiesService.getScriptProperties();
  var templateId = props.getProperty(PROP.TEMPLATE);
  if (!templateId) {
    ui.alert('Template invoice belum ada. Jalankan setupWorkspace dulu.');
    return;
  }

  var now = new Date();
  var noInvoice = 'INV-' + Utilities.formatDate(now, TIMEZONE, 'yyyyMMdd') + '-' + ('000' + row).slice(-3);
  var folder = getFolder_(PROP.FOLDER_INVOICE, FOLDER_INVOICE_NAME);

  var copy = DriveApp.getFileById(templateId).makeCopy(noInvoice + ' - ' + r[COL.NAMA - 1], folder);
  var doc = DocumentApp.openById(copy.getId());
  var body = doc.getBody();

  var map = {
    '{{NO_INVOICE}}': noInvoice,
    '{{TANGGAL_INVOICE}}': Utilities.formatDate(now, TIMEZONE, 'dd MMM yyyy'),
    '{{TANGGAL_ORDER}}': display[COL.TANGGAL - 1],
    '{{STATUS}}': 'Invoiced',
    '{{NAMA_KLIEN}}': display[COL.NAMA - 1],
    '{{NO_WA}}': display[COL.WA - 1],
    '{{JENIS_LAYANAN}}': display[COL.LAYANAN - 1],
    '{{JUMLAH_VIDEO}}': display[COL.JUMLAH - 1],
    '{{DURASI}}': display[COL.DURASI - 1],
    '{{TARGET_DEADLINE}}': display[COL.DEADLINE - 1],
    '{{HARGA_DEAL}}': formatRupiah_(harga),
    '{{BRIEF}}': display[COL.BRIEF - 1] ? String(display[COL.BRIEF - 1]).slice(0, 500) : (r[COL.BRIEF_PDF - 1] ? 'Lihat PDF brief' : '-')
  };
  Object.keys(map).forEach(function (key) {
    replaceLiteral_(body, key, map[key]);
  });
  doc.saveAndClose();

  var pdf = folder.createFile(copy.getAs(MimeType.PDF).setName(noInvoice + ' - ' + r[COL.NAMA - 1] + '.pdf'));
  copy.setTrashed(true); // hapus Docs sementara

  sheet.getRange(row, COL.INVOICE).setValue(pdf.getUrl());
  sheet.getRange(row, COL.STATUS).setValue('Invoiced');
  SpreadsheetApp.flush();

  ui.alert('Invoice ' + noInvoice + ' berhasil dibuat.\n\n' + pdf.getUrl());
}

function formatRupiah_(n) {
  var s = Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return 'Rp ' + s;
}

/** Ganti placeholder dengan teks apa adanya (aman untuk karakter seperti $ atau \\). */
function replaceLiteral_(body, key, value) {
  var text = value === undefined || value === null ? '' : String(value);
  var pattern = escapeRegex_(key);
  var found = body.findText(pattern);
  var guard = 0;
  while (found && guard < 200) {
    var el = found.getElement().asText();
    var start = found.getStartOffset();
    var end = found.getEndOffsetInclusive();
    el.deleteText(start, end);
    if (text) el.insertText(start, text);
    found = body.findText(pattern);
    guard++;
  }
}

function escapeRegex_(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
