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
var SCRIPT_VERSION = 3;

// Voice: Gemini models tried in this order (a busy or missing model falls through
// to the next). Change them without editing code with a Script Property
// GEMINI_MODELS, e.g. "gemini-3.8-flash,gemini-3.6-flash".
var GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];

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
    .addItem('Set up voice (AI key)', 'setAiKey')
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

// Saves the Gemini API key in Script Properties. It never leaves this script:
// the app sends its voice here, and only this script talks to Gemini.
function setAiKey() {
  var ui = SpreadsheetApp.getUi();
  var has = !!PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  var r = ui.prompt('Set up voice',
    (has ? 'A key is already saved. Paste a new one to replace it, or press Cancel.\n\n' : '') +
    'Paste your Gemini API key from aistudio.google.com (Get API key).',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var key = r.getResponseText().trim();
  if (!/^[A-Za-z0-9_\-]{20,100}$/.test(key)) { ui.alert('That doesn\'t look like an API key. Nothing was saved.'); return; }
  PropertiesService.getScriptProperties().setProperty('GEMINI_KEY', key);
  ui.alert('Saved. Voice in the app now goes through Gemini.');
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

// The web app address must be the one shown in Deploy > Manage deployments.
// (ScriptApp.getService().getUrl() can return a different, older address,
// so it is never used here.)
function webAppUrl_(forceAsk) {
  var props = PropertiesService.getScriptProperties();
  var saved = props.getProperty('WEBAPP_URL');
  if (saved && !forceAsk) return saved;
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Web app address',
    'In Apps Script, open Deploy > Manage deployments, copy the Web app URL (it ends in /exec), and paste it here.',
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
  if (body.ai) {
    try { return json_({ ok: true, ai: ai_(body.ai) }); }
    catch (err) { return json_({ ok: true, ai: { error: 'ai', detail: String(err && err.message || err) } }); }
  }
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

/* ---------- Voice assistant (Gemini) ---------- */

// req: { audio: base64, mime, text, listId }. Returns
// { kind: 'add' | 'answer', heard, tasks: [...], answer } or { error }.
function ai_(req) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('GEMINI_KEY');
  if (!key) return { error: 'no-key' };
  if (!req.audio && !String(req.text || '').trim()) return { error: 'empty' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var d;
  try { d = load_(); } finally { lock.releaseLock(); }

  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone() || 'Africa/Casablanca';
  var now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var weekday = Utilities.formatDate(now, tz, 'EEEE');
  var pname = {}; d.projects.forEach(function (p) { pname[p.id] = p.name; });
  var lname = {}; d.lists.forEach(function (l) { lname[l.id] = l.name; });
  var lists = d.lists.map(function (l) { return { id: l.id, name: l.name, project: pname[l.pid] || '' }; });
  var inbox = (d.lists.filter(function (l) { return l.id === 'inbox' || /^inbox$/i.test(l.name); })[0] || d.lists[0] || {}).id || '';
  var subsBy = {}; d.subs.forEach(function (s) { (subsBy[s.tid] = subsBy[s.tid] || []).push((s.done ? '[x] ' : '[ ] ') + s.text); });
  var cutoff = Utilities.formatDate(new Date(now.getTime() - 90 * 864e5), tz, 'yyyy-MM-dd');
  var tasks = d.tasks.filter(function (t) { return !t.done || String(t.doneAt).slice(0, 10) >= cutoff; }).slice(0, 600).map(function (t) {
    var l = d.lists.filter(function (x) { return x.id === t.lid; })[0] || {};
    var o = { title: t.title, list: lname[t.lid] || '', project: pname[l.pid] || '', due: t.due || '', done: t.done };
    if (t.star) o.starred = true;
    if (t.done && t.doneAt) o.doneOn = Utilities.formatDate(new Date(t.doneAt), tz, 'yyyy-MM-dd');
    if (t.notes) o.notes = String(t.notes).slice(0, 200);
    if (subsBy[t.id]) o.subtasks = subsBy[t.id].slice(0, 10);
    return o;
  });
  var openList = req.listId && lname[req.listId] ? 'The user is looking at the list "' + lname[req.listId] + '" (id ' + req.listId + ').' : '';

  var prompt = [
    'You are the voice assistant inside MyTasks, Ahmed\'s personal to-do app.',
    'Today is ' + weekday + ' ' + today + ' (time zone ' + tz + ').',
    req.audio ? 'His request is in the audio. He may speak English, French, Moroccan Darija or a mix, pause, or correct himself: use what he finally meant.'
              : 'His request is this text: """' + String(req.text).slice(0, 4000) + '"""',
    openList,
    '',
    'Decide what he wants:',
    '- "add": he wants to add one or more tasks.',
    '- "answer": he asks about his tasks (what is due, what is next week, what he finished, what is in a list...).',
    'If he does both, use "add" and also fill "answer".',
    '',
    'Return only JSON in this shape:',
    '{"kind":"add" or "answer","heard":"what he said, as a short transcript","tasks":[{"title":"","listId":"","due":"","notes":"","star":false,"subtasks":[]}],"answer":""}',
    '',
    'Rules for tasks:',
    '- title: short, starts with a verb, in the language he used. Extra details (people, places, context) go in notes.',
    '- listId: the id of the list he names or means, from Lists below. A project name means its first list. If nothing fits, use "' + (req.listId && lname[req.listId] ? req.listId : inbox) + '".',
    '- due: YYYY-MM-DD. Resolve relative dates from today (tomorrow, Monday, next week = next Monday, demain, lundi prochain, fin du mois...). Empty if he gives no date.',
    '- star: true only if he says it is important, urgent or a priority.',
    '- subtasks: only steps he lists for that task; otherwise [].',
    'Rules for answers:',
    '- Use only the tasks below. Be short and clear, in the language he used. Plain text; use "- " at the start of a line for lists.',
    '- Write dates as weekday, day and month (e.g. Monday 22 December). Say plainly if nothing matches.',
    '',
    'Lists: ' + JSON.stringify(lists),
    'Tasks (open ones, and ones done in the last 90 days): ' + JSON.stringify(tasks)
  ].join('\n');

  var parts = [{ text: prompt }];
  if (req.audio) parts.push({ inline_data: { mime_type: String(req.mime || 'audio/wav').split(';')[0], data: String(req.audio) } });
  var payload = JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } });

  var models = (props.getProperty('GEMINI_MODELS') || GEMINI_MODELS.join(',')).split(',').map(function (m) { return m.trim(); }).filter(String);
  var lastErr = '';
  for (var i = 0; i < models.length; i++) {
    var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(models[i]) + ':generateContent', {
      method: 'post', contentType: 'application/json', payload: payload, muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key }
    });
    var code = res.getResponseCode();
    if (code === 200) {
      var j = JSON.parse(res.getContentText());
      var txt = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      txt = txt.map(function (p) { return p.text || ''; }).join('');
      return cleanAi_(txt, d, inbox);
    }
    lastErr = 'Gemini ' + code + ': ' + res.getContentText().slice(0, 300);
    if (code === 400 && /API key/i.test(lastErr)) return { error: 'bad-key' };
    if (code === 401 || code === 403) return { error: 'bad-key' };
    if ([404, 429, 500, 502, 503, 504].indexOf(code) < 0) break;
  }
  return { error: 'ai', detail: lastErr };
}

// Checks what Gemini returned and keeps only what the app can use.
function cleanAi_(txt, d, inbox) {
  var o;
  try { o = JSON.parse(String(txt).replace(/^```(?:json)?|```$/g, '').trim()); }
  catch (err) { return { error: 'ai', detail: 'Gemini did not return JSON.' }; }
  var ids = {}; d.lists.forEach(function (l) { ids[l.id] = true; });
  var tasks = (Array.isArray(o.tasks) ? o.tasks : []).slice(0, 20).map(function (t) {
    t = t || {};
    var due = /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '';
    return {
      title: String(t.title || '').trim().slice(0, 300),
      listId: ids[t.listId] ? t.listId : inbox,
      due: due,
      notes: String(t.notes || '').trim().slice(0, 2000),
      star: t.star === true,
      subtasks: (Array.isArray(t.subtasks) ? t.subtasks : []).map(function (x) { return String(x).trim().slice(0, 300); }).filter(String).slice(0, 20)
    };
  }).filter(function (t) { return t.title; });
  return {
    kind: o.kind === 'add' && tasks.length ? 'add' : 'answer',
    heard: String(o.heard || '').slice(0, 2000),
    tasks: tasks,
    answer: String(o.answer || '').slice(0, 4000)
  };
}
