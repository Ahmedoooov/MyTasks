/**
 * MyTasks: the bridge between the MyTasks app and this Google Sheet.
 *
 * Paste this whole file into Extensions > Apps Script of the "ToDo App" sheet,
 * then deploy it as a web app (Execute as: Me, Who has access: Anyone).
 * After that, use the sheet menu "To-do app > Connect phone".
 *
 * The app only talks to this script, and every call must carry the secret
 * connection code kept in Script Properties (TOKEN). The sheet is the database:
 * nothing is stored anywhere else.
 */

var APP_URL = 'https://ahmedoooov.github.io/MyTasks/';
var SCRIPT_VERSION = 2;

// Each tab the app uses: field name in the app, and header label in the sheet.
var TABS = {
  projects: { sheet: 'Projects', fields: [['id', 'ID'], ['name', 'Name'], ['color', 'Color'], ['order', 'Order']] },
  lists:    { sheet: 'Lists',    fields: [['id', 'ID'], ['pid', 'Project ID'], ['name', 'Name'], ['order', 'Order']] },
  tasks:    { sheet: 'Tasks',    fields: [['id', 'ID'], ['lid', 'List ID'], ['title', 'Title'], ['notes', 'Notes'], ['due', 'Due'],
                                          ['star', 'Star'], ['done', 'Done'], ['doneAt', 'Done at'], ['order', 'Order'], ['created', 'Created']] },
  subs:     { sheet: 'Subtasks', fields: [['id', 'ID'], ['tid', 'Task ID'], ['text', 'Text'], ['done', 'Done'], ['order', 'Order']] }
};
var BOOL = { star: true, done: true };
var NUM = { order: true };
var MAX_LEN = { notes: 5000 };

/* ---------- Sheet menu ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('To-do app')
    .addItem('Connect phone', 'connectPhone')
    .addItem('Check the connection', 'checkConnection')
    .addSeparator()
    .addItem('Change the web app address', 'changeWebAppUrl')
    .addItem('Make a new connection code', 'newConnectionCode')
    .addToUi();
}

function connectPhone() {
  var ui = SpreadsheetApp.getUi();
  var url = webAppUrl_();
  if (!url) return;
  var payload = Utilities.base64EncodeWebSafe(JSON.stringify({ u: url, t: token_() }));
  var link = APP_URL + '#connect=' + payload;
  var html = HtmlService.createHtmlOutput(
    '<div style="font:15px Arial,sans-serif;text-align:center;color:#0b0d14">' +
    '<p style="margin:4px 0 12px">Scan this with your phone camera.<br>It opens MyTasks already connected to this sheet.</p>' +
    '<div id="qr" style="display:inline-block;padding:12px;background:#fff;border-radius:12px;border:1px solid #dde3f5"></div>' +
    '<p style="margin:14px 0 6px"><a href="' + link + '" target="_blank" style="color:#1240e0;font-weight:bold">Open on this computer</a></p>' +
    '<p style="color:#596178;font-size:12px;margin:10px 0 0">Keep this code to yourself: anyone with it can see and change your tasks.<br>' +
    'If it ever leaks, use "Make a new connection code" and connect again.</p></div>' +
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>' +
    '<script>new QRCode(document.getElementById("qr"),{text:' + JSON.stringify(link) + ',width:240,height:240,correctLevel:QRCode.CorrectLevel.L});</script>'
  ).setWidth(380).setHeight(470);
  ui.showModalDialog(html, 'Connect MyTasks');
}

// Checks the sheet tabs, then calls the web app the way the phone does
// (without a Google sign-in), and says in plain words what to fix.
function checkConnection() {
  var ui = SpreadsheetApp.getUi();
  var lines = [];
  try {
    var d = load_();
    lines.push('✅ Sheet: OK (' + d.tasks.length + ' tasks in ' + d.lists.length + ' lists).');
  } catch (err) {
    lines.push('❌ Sheet: ' + (err && err.message || err));
  }
  var url = PropertiesService.getScriptProperties().getProperty('WEBAPP_URL');
  if (!url) {
    lines.push('❌ Web app address: not saved yet. Use "Connect phone" first.');
  } else {
    var fix = 'To fix it: Extensions > Apps Script > Deploy > Manage deployments > pencil icon > ' +
      'Version: New version, Execute as: Me, Who has access: Anyone > Deploy. Then run this check again.';
    try {
      var r = UrlFetchApp.fetch(url, { followRedirects: true, muteHttpExceptions: true });
      var body = r.getContentText();
      var code = r.getResponseCode();
      if (/"app"\s*:\s*"MyTasks"/.test(body)) {
        lines.push('✅ Web app: OK. The phone can reach it.');
        lines.push('If the phone still says "Not synced", reconnect it: "Connect phone", scan the code again.');
      } else if (/MyTasks is running/.test(body) || /Script function not found/i.test(body)) {
        lines.push('❌ Web app: it is running an older copy of the script.\n' + fix);
      } else if (code === 401 || code === 403 || /accounts\.google\.com|ServiceLogin|signin/i.test(body)) {
        lines.push('❌ Web app: it only lets in people who are signed in, so the phone is turned away.\n' + fix);
      } else {
        lines.push('❌ Web app: it answered something unexpected (code ' + code + ').\n' + fix);
      }
    } catch (err) {
      lines.push('❌ Web app: it could not be reached (' + (err && err.message || err) + ').\n' +
        'Check the address with "Change the web app address".');
    }
  }
  ui.alert('MyTasks check', lines.join('\n\n'), ui.ButtonSet.OK);
}

function changeWebAppUrl() {
  PropertiesService.getScriptProperties().deleteProperty('WEBAPP_URL');
  webAppUrl_(true);
}

function newConnectionCode() {
  var ui = SpreadsheetApp.getUi();
  var ok = ui.alert('Make a new connection code?',
    'Phones connected with the old code stop syncing until you connect them again with "Connect phone".',
    ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().deleteProperty('TOKEN');
  token_();
  ui.alert('Done. Now use "To-do app > Connect phone" to connect again.');
}

function webAppUrl_(forceAsk) {
  var props = PropertiesService.getScriptProperties();
  var saved = props.getProperty('WEBAPP_URL');
  if (saved && !forceAsk) return saved;
  var auto = '';
  try { auto = ScriptApp.getService().getUrl() || ''; } catch (err) {}
  if (/^https:\/\/script\.google\.com\/.+\/exec$/.test(auto) && !forceAsk) {
    props.setProperty('WEBAPP_URL', auto);
    return auto;
  }
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Web app address',
    'Paste the "Web app" URL you got when you clicked Deploy (it ends in /exec).',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return '';
  var url = r.getResponseText().trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) {
    ui.alert('That doesn\'t look like a web app address. It should start with https://script.google.com/ and end with /exec.');
    return '';
  }
  props.setProperty('WEBAPP_URL', url);
  return url;
}

function token_() {
  var props = PropertiesService.getScriptProperties();
  var t = props.getProperty('TOKEN');
  if (!t) {
    t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('TOKEN', t);
  }
  return t;
}

/* ---------- Web app ---------- */

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.t) return json_({ ok: false, app: 'MyTasks', version: SCRIPT_VERSION, error: 'no code' });
  if (p.t !== token_()) return json_({ ok: false, error: 'auth' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return json_({ ok: true, data: load_(), now: new Date().toISOString() });
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad request' }); }
  if (!body || body.t !== token_()) return json_({ ok: false, error: 'auth' });
  var ops = Array.isArray(body.ops) ? body.ops.slice(0, 500) : [];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var applied = applyOps_(ops);
    SpreadsheetApp.flush();
    return json_({ ok: true, applied: applied, data: load_(), now: new Date().toISOString() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Reading ---------- */

// Reads one tab into memory: its sheet, a header map, and rows keyed by ID.
function table_(key) {
  var def = TABS[key];
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(def.sheet);
  if (!sh) {
    sh = ss.insertSheet(def.sheet);
    sh.getRange(1, 1, 1, def.fields.length).setValues([def.fields.map(function (f) { return f[1]; })]);
  }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var header = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var col = {};
  def.fields.forEach(function (f) {
    var i = header.indexOf(f[1]);
    if (i < 0) {                       // a missing column: add it at the end
      lastCol += 1;
      sh.getRange(1, lastCol).setValue(f[1]);
      header.push(f[1]);
      i = lastCol - 1;
    }
    col[f[0]] = i;
  });
  var lastRow = sh.getLastRow();
  var values = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues() : [];
  var rows = [], byId = {};
  values.forEach(function (v, i) {
    var o = { _row: i + 2 };
    def.fields.forEach(function (f) { o[f[0]] = String(v[col[f[0]]] || '').trim(); });
    rows.push(o);
    if (o.id) byId[o.id] = o;
  });
  return { key: key, def: def, sh: sh, col: col, width: lastCol, rows: rows, byId: byId, lastRow: lastRow };
}

function load_() {
  var t = {};
  Object.keys(TABS).forEach(function (k) { t[k] = table_(k); });
  fixHandmade_(t);
  var out = {};
  Object.keys(TABS).forEach(function (k) {
    out[k] = t[k].rows.filter(function (r) { return r.id; }).map(function (r) {
      var o = {};
      TABS[k].fields.forEach(function (f) {
        var v = r[f[0]];
        if (BOOL[f[0]]) v = /^(true|yes|1|x|✓|vrai|oui)$/i.test(v);
        else if (NUM[f[0]]) v = v === '' ? null : Number(String(v).replace(',', '.'));
        else if (f[0] === 'due') v = normDate_(v);
        o[f[0]] = v;
      });
      return o;
    });
  });
  return out;
}

// Rows typed by hand into the sheet may have no ID, or a task with no list.
// Give them what the app needs so they show up and can be edited.
function fixHandmade_(t) {
  var stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMddHHmmss');
  var n = 0;
  var need = { projects: 'name', lists: 'name', tasks: 'title', subs: 'text' };
  Object.keys(need).forEach(function (k) {
    var tb = t[k];
    tb.rows.forEach(function (r) {
      if (!r.id && r[need[k]]) {
        r.id = 'h' + stamp + '-' + (++n);
        tb.sh.getRange(r._row, tb.col.id + 1).setValue(r.id);
        tb.byId[r.id] = r;
      }
    });
  });
  var firstList = t.lists.rows.filter(function (r) { return r.id; })[0];
  var inbox = t.lists.byId.inbox || firstList;
  if (inbox) {
    t.tasks.rows.forEach(function (r) {
      if (r.id && (!r.lid || !t.lists.byId[r.lid])) {
        r.lid = inbox.id;
        t.tasks.sh.getRange(r._row, t.tasks.col.lid + 1).setValue(r.lid);
      }
    });
  }
}

// Accepts 2026-12-31, 31/12/2026 or 31-12-2026, and returns 2026-12-31.
function normDate_(s) {
  s = String(s || '').trim();
  if (!s) return '';
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad_(m[2]) + '-' + pad_(m[3]);
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (m) return m[3] + '-' + pad_(m[2]) + '-' + pad_(m[1]);
  return s;
}
function pad_(n) { return ('0' + n).slice(-2); }

/* ---------- Writing ---------- */

// ops: {o:'add', tab, row:{...}} | {o:'set', tab, id, f:{...}} | {o:'del', tab, id}
function applyOps_(ops) {
  var tables = {}, appends = {}, dels = {}, applied = 0;
  function tb(k) { return tables[k] || (tables[k] = table_(k)); }

  ops.forEach(function (op) {
    if (!op || !TABS[op.tab]) return;
    var t = tb(op.tab);
    var ap = appends[op.tab] || (appends[op.tab] = []);
    var dl = dels[op.tab] || (dels[op.tab] = {});
    if (op.o === 'add') {
      var row = op.row || {};
      var id = cleanId_(row.id);
      if (!id || t.byId[id]) return;
      var o = { id: id, _new: true };
      t.def.fields.forEach(function (f) { if (f[0] !== 'id') o[f[0]] = cell_(f[0], row[f[0]]); });
      ap.push(o);
      t.byId[id] = o;
      applied++;
    } else if (op.o === 'set') {
      var r = t.byId[cleanId_(op.id)];
      if (!r || dl[r.id]) return;
      var f = op.f || {};
      Object.keys(f).forEach(function (k) {
        if (k === 'id' || !(k in t.col)) return;
        var v = cell_(k, f[k]);
        r[k] = v;
        if (!r._new) t.sh.getRange(r._row, t.col[k] + 1).setValue(v);
      });
      applied++;
    } else if (op.o === 'del') {
      var d = t.byId[cleanId_(op.id)];
      if (!d) return;
      delete t.byId[d.id];
      if (d._new) appends[op.tab] = ap.filter(function (x) { return x !== d; });
      else dl[d.id] = d._row;
      applied++;
    }
  });

  Object.keys(tables).forEach(function (k) {
    var t = tables[k];
    var ap = appends[k] || [];
    if (ap.length) {
      var grid = ap.map(function (o) {
        var line = [];
        for (var i = 0; i < t.width; i++) line.push('');
        t.def.fields.forEach(function (f) { line[t.col[f[0]]] = f[0] === 'id' ? o.id : o[f[0]]; });
        return line;
      });
      t.sh.getRange(t.lastRow + 1, 1, grid.length, t.width).setValues(grid);
    }
    var rows = Object.keys(dels[k] || {}).map(function (id) { return dels[k][id]; }).sort(function (a, b) { return b - a; });
    rows.forEach(function (r) { t.sh.deleteRow(r); });
  });
  return applied;
}

function cleanId_(id) {
  id = String(id == null ? '' : id).trim();
  return /^[A-Za-z0-9_.:-]{1,80}$/.test(id) ? id : '';
}

// Turns an app value into what goes in the cell. Text that starts with "=" is
// kept as text, never run as a formula.
function cell_(k, v) {
  if (BOOL[k]) return v === true || v === 'TRUE' || v === 'true' ? 'TRUE' : 'FALSE';
  if (NUM[k]) { var n = Number(v); return isFinite(n) ? n : ''; }
  var s = v == null ? '' : String(v);
  s = s.slice(0, MAX_LEN[k] || 500);
  if (/^[=+@]/.test(s) || /^-[^\s\d]/.test(s)) s = "'" + s;
  return s;
}
