/* MyTasks app. Data lives in your Google Sheet; this file is the whole app. */
(() => {
'use strict';
const VERSION = '1.1.0';

/* ---------- Small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const plus = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return ymd(d); };
const asDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const diff = s => Math.round((asDate(s) - asDate(plus(0))) / 864e5);
const nid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const K = { conn: 'mt.conn', data: 'mt.data', queue: 'mt.queue', demo: 'mt.demo', prefs: 'mt.prefs', synced: 'mt.synced' };
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
const COLORS = ['#1240E0', '#FF5A3C', '#0AA5A5', '#F2A900', '#E5407A', '#11A36A', '#2F7BFF', '#5A6478'];
const okColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#1240E0';

const I = {
  check: '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4L18 8"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
  sub: '<svg viewBox="0 0 24 24"><path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M10 13h6M13 10l3 3-3 3"/></svg>',
  paint: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.3"/><circle cx="12" cy="7.5" r="1.3"/><circle cx="16" cy="10" r="1.3"/><path d="M12 21a3 3 0 0 1 0-6h2"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/></svg>'
};

/* ---------- State ---------- */
let prefs = Object.assign({ theme: 'auto', name: '', lang: 'en-US', showDone: true }, load(K.prefs, {}));
let conn = load(K.conn, null);
let queue = conn ? load(K.queue, []) : [];
let D = null;
let view = { tab: 'today', list: null };
let syncState = { s: conn ? 'busy' : 'demo', msg: '' };
let dragging = false, renderLater = false;
let problem = null; // why the last sync failed: { kind: 'reach' | 'script', text }

function emptyData() { return { projects: [], lists: [], tasks: [], subs: [] }; }
function normalize(d) {
  const out = emptyData();
  if (!d) return out;
  for (const k of Object.keys(out)) out[k] = Array.isArray(d[k]) ? d[k].filter(r => r && r.id).map(r => ({ ...r })) : [];
  for (const t of out.tasks) { t.star = !!t.star; t.done = !!t.done; t.due = isDate(t.due) ? t.due : ''; t.notes = t.notes || ''; t.title = t.title || ''; }
  for (const s of out.subs) s.done = !!s.done;
  return out;
}

function demoData() {
  const iso = new Date().toISOString(), t = [], s = [];
  const P = [{ id: 'personal', name: 'Personal', color: '#FF5A3C', order: 1 }, { id: 'work', name: 'Work', color: '#1240E0', order: 2 }, { id: 'side', name: 'Side projects', color: '#0AA5A5', order: 3 }];
  const L = [{ id: 'inbox', pid: 'personal', name: 'Inbox', order: 1 }, { id: 'home', pid: 'personal', name: 'Home', order: 2 },
    { id: 'agenda', pid: 'work', name: "President's agenda", order: 1 }, { id: 'events', pid: 'work', name: 'Events', order: 2 },
    { id: 'apps', pid: 'side', name: 'Apps', order: 1 }];
  let n = 0;
  const T = (lid, title, o = {}) => { const id = 'd' + (++n); t.push({ id, lid, title, notes: o.n || '', due: o.d === undefined ? '' : plus(o.d), star: !!o.s, done: !!o.x, doneAt: o.x ? new Date(Date.now() - (o.x === 2 ? 3600e3 : 3 * 864e5)).toISOString() : '', order: n, created: iso });
    (o.u || []).forEach((x, i) => s.push({ id: id + 's' + i, tid: id, text: x.replace(/^\+/, ''), done: x[0] === '+', order: i + 1 })); };
  T('agenda', 'Confirm the agenda for Monday', { d: 0, s: 1, n: 'Check with the Chief of Staff before sending.', u: ['+Check the room booking', 'Send the draft', 'Print copies'] });
  T('agenda', 'Reply to the conference invitation', { d: -1 });
  T('agenda', 'Prepare the travel file for January', { d: 3, n: 'Flights, hotel and visa letter.' });
  T('agenda', 'Send the weekly requests summary', { x: 2 });
  T('events', 'Write the wrap-up note for the December event', { d: 0 });
  T('events', 'Send thank-you emails to the speakers', { d: 2 });
  T('inbox', 'Try adding a task by voice', { d: 0, s: 1, n: 'Tap the mic and say: add buy printer ink tomorrow to Home' });
  T('home', 'Pay the electricity bill', { d: -2 });
  T('home', 'Fix the kitchen light');
  T('apps', 'Connect MyTasks to my Google Sheet', { d: 1, u: ['Open the sheet menu To-do app', 'Scan the code'] });
  return { projects: P, lists: L, tasks: t, subs: s };
}

/* ---------- Lookups ---------- */
const byOrder = (a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || String(a.created || '').localeCompare(String(b.created || '')) || String(a.id).localeCompare(String(b.id));
const getP = id => D.projects.find(p => p.id === id);
const getL = id => D.lists.find(l => l.id === id);
const getT = id => D.tasks.find(t => t.id === id);
const projectsSorted = () => D.projects.slice().sort(byOrder);
const listsOf = pid => D.lists.filter(l => l.pid === pid).sort(byOrder);
const orphanLists = () => D.lists.filter(l => !getP(l.pid)).sort(byOrder);
const tasksOf = lid => D.tasks.filter(t => t.lid === lid);
const openOf = lid => tasksOf(lid).filter(t => !t.done).sort(byOrder);
const doneOf = lid => tasksOf(lid).filter(t => t.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
const subsOf = tid => D.subs.filter(s => s.tid === tid).sort(byOrder);
const colorOfList = l => okColor(l && getP(l.pid)?.color);
const maxOrder = arr => arr.reduce((m, r) => Math.max(m, Number(r.order) || 0), 0);
const inboxId = () => (getL('inbox') || D.lists.find(l => /^inbox$/i.test(l.name)) || D.lists.slice().sort(byOrder)[0])?.id;
const doneToday = t => t.done && t.doneAt && ymd(new Date(t.doneAt)) === plus(0);

const short = s => asDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function dueText(s) {
  const d = diff(s);
  if (d < 0) return d === -1 ? 'Yesterday' : 'Overdue · ' + short(s);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d < 7) return asDate(s).toLocaleDateString('en-GB', { weekday: 'long' });
  return short(s);
}
const dueCount = () => D.tasks.filter(t => !t.done && t.due && diff(t.due) <= 0).length;

/* ---------- Changes and sync ---------- */
function applyOp(d, o) {
  const arr = d[o.tab];
  if (!arr) return;
  if (o.o === 'add') { if (!arr.some(r => r.id === o.row.id)) arr.push({ ...o.row }); }
  else if (o.o === 'set') { const r = arr.find(r => r.id === o.id); if (r) Object.assign(r, o.f); }
  else if (o.o === 'del') { const i = arr.findIndex(r => r.id === o.id); if (i >= 0) arr.splice(i, 1); }
}
function change(...ops) {
  for (const o of ops) applyOp(D, o);
  if (conn) { queue.push(...ops); save(K.queue, queue); save(K.data, D); scheduleFlush(); setSync('busy'); }
  else save(K.demo, D);
}
const add = (tab, row) => ({ o: 'add', tab, row });
const set = (tab, id, f) => ({ o: 'set', tab, id, f });
const del = (tab, id) => ({ o: 'del', tab, id });

let flushTimer = 0, flushing = false, retry = 0;
function scheduleFlush(ms = 600) { if (!conn) return; clearTimeout(flushTimer); flushTimer = setTimeout(flush, ms); }

async function call(ops) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 30000);
  try {
    let r;
    try {
      r = ops
        ? await fetch(conn.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ t: conn.t, ops }), signal: ctl.signal })
        : await fetch(conn.u + '?t=' + encodeURIComponent(conn.t) + '&_=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    } catch (err) { const e = new Error(err && err.name === 'AbortError' ? 'The script took too long to answer.' : 'The script could not be reached.'); e.reach = true; throw e; }
    if (!r.ok) throw new Error('The script answered with error ' + r.status + '.');
    let j;
    try { j = await r.json(); } catch (_) { const e = new Error('The script did not answer like MyTasks expects.'); e.reach = true; throw e; }
    if (!j.ok) { const e = new Error(j.error || 'error'); e.auth = j.error === 'auth'; throw e; }
    return j;
  } finally { clearTimeout(to); }
}

async function flush() {
  if (!conn || flushing) return;
  flushing = true;
  const batch = queue.slice(0, 150);
  setSync('busy');
  try {
    const res = await call(batch.length ? batch : null);
    queue = queue.slice(batch.length);
    save(K.queue, queue);
    D = normalize(res.data);
    for (const o of queue) applyOp(D, o);
    save(K.data, D);
    save(K.synced, Date.now());
    retry = 0; problem = null;
    setSync(queue.length ? 'busy' : 'ok');
    render();
    if (queue.length) scheduleFlush(50);
  } catch (e) {
    if (e.auth) { problem = null; setSync('err', 'Reconnect'); }
    else {
      if (navigator.onLine === false) { problem = null; setSync('off'); }
      else {
        const alive = e.reach ? await probe() : true;
        problem = alive ? { kind: 'script', text: e.message } : { kind: 'reach', text: e.message };
        setSync('err');
      }
      render();
      retry = Math.min(retry + 1, 6);
      clearTimeout(flushTimer);
      flushTimer = setTimeout(flush, 3000 * 2 ** retry);
    }
  } finally { flushing = false; }
}

// Asks the script for its name only, without the code: tells "can't reach it" apart from other errors.
async function probe() {
  try {
    const r = await fetch(conn.u + '?_=' + Date.now(), { cache: 'no-store' });
    const j = await r.json();
    return j && j.app === 'MyTasks';
  } catch (_) { return false; }
}

function setSync(s, msg = '') {
  syncState = { s, msg };
  const b = $('#sync');
  b.className = 'sync ' + s;
  const label = { demo: 'Demo', ok: 'Saved', busy: queue.length ? 'Saving' : 'Syncing', off: 'Offline', err: msg || 'Not synced' }[s];
  b.querySelector('span').textContent = label;
  b.setAttribute('aria-label', 'Sync status: ' + label + '. Open settings');
}

/* ---------- Task actions ---------- */
function setDone(t, on) {
  if (on) change(set('tasks', t.id, { done: true, doneAt: new Date().toISOString() }));
  else change(set('tasks', t.id, { done: false, doneAt: '', order: maxOrder(tasksOf(t.lid)) + 1 }));
}
function addTask(lid, title, extra = {}) {
  const row = { id: nid('t'), lid, title, notes: '', due: '', star: false, done: false, doneAt: '', order: maxOrder(tasksOf(lid)) + 1, created: new Date().toISOString(), ...extra };
  change(add('tasks', row));
  return row;
}
function deleteTask(t) {
  const subs = subsOf(t.id).map(s => ({ ...s })), copy = { ...t };
  change(...subs.map(s => del('subs', s.id)), del('tasks', t.id));
  render();
  toast('Task deleted', 'Undo', () => { change(add('tasks', copy), ...subs.map(s => add('subs', s))); render(); });
}
function deleteListOps(l) {
  const ops = [];
  for (const t of tasksOf(l.id)) { for (const s of subsOf(t.id)) ops.push(del('subs', s.id)); ops.push(del('tasks', t.id)); }
  ops.push(del('lists', l.id));
  return ops;
}

/* ---------- Rendering ---------- */
const main = $('#main');

function art(kind) {
  if (kind === 'sun') return `<svg viewBox="0 0 150 120" aria-hidden="true"><circle cx="75" cy="62" r="46" fill="color-mix(in srgb,var(--acc) 12%,transparent)"/><circle cx="75" cy="62" r="30" fill="#f2a900"/><g stroke="#f2a900" stroke-width="5" stroke-linecap="round"><path d="M75 14v8M75 102v8M27 62h8M115 62h8M41 28l6 6M103 90l6 6M41 96l6-6M103 34l6-6"/></g><path d="M63 62l8 8 16-16" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<svg viewBox="0 0 150 120" aria-hidden="true"><rect x="38" y="22" width="74" height="84" rx="14" fill="color-mix(in srgb,var(--acc) 12%,transparent)"/><rect x="50" y="40" width="50" height="8" rx="4" fill="color-mix(in srgb,var(--acc) 35%,transparent)"/><rect x="50" y="58" width="38" height="8" rx="4" fill="color-mix(in srgb,var(--acc) 25%,transparent)"/><rect x="50" y="76" width="44" height="8" rx="4" fill="color-mix(in srgb,var(--acc) 18%,transparent)"/><circle cx="108" cy="92" r="16" fill="#11a36a"/><path d="M100 92l6 6 10-11" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function row(t, ctx) {
  const l = getL(t.lid), pc = colorOfList(l);
  let chip = '';
  if (t.due) { const d = diff(t.due), c = t.done ? '' : d < 0 ? ' late' : d === 0 ? ' now' : ''; chip = `<span class="chip${c}">${I.cal}${esc(dueText(t.due))}</span>`; }
  const subs = subsOf(t.id), sd = subs.filter(s => s.done).length;
  const meta = chip + (ctx === 'today' && l ? `<span class="chip lst">${esc(l.name)}</span>` : '') + (subs.length ? `<span class="chip">${I.sub}${sd}/${subs.length}</span>` : '') + (t.notes ? `<span class="chip" title="Has notes">${I.note}</span>` : '');
  const grip = ctx === 'list' && !t.done ? `<button class="grip" aria-label="Drag to reorder, or use the arrow keys">${I.grip}</button>` : '';
  return `<li class="task${t.done ? ' done' : ''}" data-id="${esc(t.id)}" style="--pc:${pc}">${grip}<button class="chk" data-act="done" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.title)}"><span>${I.check}</span></button><button class="body" data-act="open"><span class="tt">${esc(t.title)}</span>${meta ? `<span class="meta">${meta}</span>` : ''}</button><button class="star${t.star ? ' on' : ''}" data-act="star" aria-pressed="${t.star}" aria-label="Priority">${I.star}</button></li>`;
}
const grp = (name, arr, cls, ctx = 'today') => arr.length ? `<h3 class="grp ${cls}"><i></i>${name}<b>${arr.length}</b></h3><ul class="tasks">${arr.map(t => row(t, ctx)).join('')}</ul>` : '';

function banner() {
  if (!conn) return `<div class="banner">${I.info}<span>You're looking at sample tasks.</span><button data-go="settings">Connect</button></div>`;
  if (syncState.s === 'err' && syncState.msg === 'Reconnect') return `<div class="banner">${I.info}<span>This phone needs to connect again.</span><button data-go="settings">How</button></div>`;
  if (problem) return `<div class="banner">${I.info}<span>Your tasks aren't syncing with the sheet yet.</span><button data-go="settings">How to fix</button></div>`;
  return '';
}

function todayView() {
  const t0 = plus(0), open = D.tasks.filter(t => !t.done && t.due);
  const by = (a, b) => (b.star - a.star) || a.due.localeCompare(b.due) || byOrder(a, b);
  const over = open.filter(t => t.due < t0).sort(by);
  const now = open.filter(t => t.due === t0).sort(by);
  const soon = open.filter(t => { const d = diff(t.due); return d >= 1 && d <= 7; }).sort((a, b) => a.due.localeCompare(b.due) || (b.star - a.star) || byOrder(a, b));
  const fin = D.tasks.filter(doneToday).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
  let html = banner();
  if (!over.length && !now.length) html += `<div class="empty">${art('sun')}<b>All clear for today</b>${soon.length ? 'Nothing is due. Get ahead with the next few days below.' : 'Tap the mic to add a task.'}</div>`;
  html += grp('Overdue', over, 'late') + grp('Today', now, 'now') + grp('Next 7 days', soon, 'soon') + grp('Done today', fin, 'fin');
  return html;
}

function projectsView() {
  const block = (p, lists) => {
    const pc = okColor(p.color), open = lists.reduce((a, l) => a + openOf(l.id).length, 0);
    const rows = lists.map(l => {
      const o = openOf(l.id), d = tasksOf(l.id).length - o.length, late = o.filter(t => t.due && diff(t.due) < 0).length;
      const pct = o.length + d ? Math.round(d / (o.length + d) * 100) : 0;
      return `<li><button class="lrow" data-list="${esc(l.id)}"><span>${esc(l.name)}</span><b class="cnt">${late ? `<em>${late} overdue</em>` : ''}${o.length}${I.right}</b><span class="bar2" aria-hidden="true"><i style="width:${pct}%"></i></span></button></li>`;
    }).join('');
    return `<section class="proj" style="--pc:${pc}"><header><span class="ptile" aria-hidden="true">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</span><h3>${esc(p.name)}<small>${open} open · ${lists.length} ${lists.length === 1 ? 'list' : 'lists'}</small></h3>${p.id ? `<button class="iconbtn" data-pmenu="${esc(p.id)}" aria-label="Options for ${esc(p.name)}">${I.dots}</button>` : ''}</header><ul class="lists">${rows}</ul>${p.id ? `<button class="ghost" data-newlist="${esc(p.id)}">${I.plus}New list</button>` : ''}</section>`;
  };
  let html = banner() + projectsSorted().map(p => block(p, listsOf(p.id))).join('');
  const orph = orphanLists();
  if (orph.length) html += block({ id: '', name: 'Other lists', color: '#5A6478' }, orph);
  if (!D.projects.length && !orph.length) html += `<div class="empty">${art('list')}<b>No projects yet</b>Start with one, like Work or Personal.</div>`;
  return html + `<button class="ghost newproj" id="newproj">${I.plus}New project</button>`;
}

function listView(l) {
  const o = openOf(l.id), d = doneOf(l.id);
  return banner() + `<form class="add" id="addf"><input id="addin" placeholder="Add a task" autocomplete="off" enterkeyhint="done" aria-label="New task"><button aria-label="Add task">${I.plus}</button></form>` +
    (o.length ? `<ul class="tasks" id="act">${o.map(t => row(t, 'list')).join('')}</ul>` : `<div class="empty">${art('list')}<b>Nothing left here</b>Add a task above, or tap the mic.</div>`) +
    (d.length ? `<details class="donebox"${prefs.showDone ? ' open' : ''}><summary>${I.right}Done · ${d.length}</summary><ul class="tasks">${d.map(t => row(t, 'list')).join('')}</ul></details>` : '');
}

function greeting() {
  const h = new Date().getHours();
  return (h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (prefs.name ? ', ' + prefs.name : '');
}

function heroHtml(v, l) {
  const top = $('#top');
  if (v === 'list') {
    const c = colorOfList(l);
    top.style.setProperty('--h1', `color-mix(in srgb, ${c} 78%, #000)`);
    top.style.setProperty('--h2', c);
    top.style.setProperty('--h3', `color-mix(in srgb, ${c} 72%, #fff)`);
  } else { top.style.removeProperty('--h1'); top.style.removeProperty('--h2'); top.style.removeProperty('--h3'); }
  if (v === 'today') {
    const t0 = plus(0), open = D.tasks.filter(t => !t.done && t.due && t.due <= t0), fin = D.tasks.filter(doneToday);
    const total = open.length + fin.length, frac = total ? fin.length / total : 1, C = 2 * Math.PI * 36;
    const lateN = open.filter(t => t.due < t0).length;
    const sum = open.length ? `${open.length} to do today${lateN ? ` · ${lateN} overdue` : ''}` : fin.length ? 'Everything for today is done' : 'Nothing due today';
    return `<div class="hello"><div class="txt"><p>${esc(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${esc(greeting())}</h1><div class="sum">${esc(sum)}</div></div>
<div class="ring" role="img" aria-label="${fin.length} of ${total} done today"><svg viewBox="0 0 84 84"><circle class="bgc" cx="42" cy="42" r="36"/><circle class="fg" cx="42" cy="42" r="36" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}"/></svg><b>${total ? `<span>${fin.length}/${total}<small>done</small></span>` : I.check}</b></div></div>`;
  }
  if (v === 'projects') {
    const open = D.tasks.filter(t => !t.done), late = open.filter(t => t.due && diff(t.due) < 0).length, today = open.filter(t => t.due && diff(t.due) === 0).length;
    return `<div class="ttl"><p>${D.projects.length} ${D.projects.length === 1 ? 'project' : 'projects'} · ${D.lists.length} lists</p><h1>Projects</h1><div class="stats"><span class="pill">${open.length} open</span>${today ? `<span class="pill">${today} due today</span>` : ''}${late ? `<span class="pill">${late} overdue</span>` : ''}</div></div>`;
  }
  const o = openOf(l.id).length, d = tasksOf(l.id).length - o;
  return `<div class="ttl"><p>${esc(getP(l.pid)?.name || 'Other lists')}</p><h1>${esc(l.name)}</h1><div class="stats"><span class="pill">${o} open</span>${d ? `<span class="pill">${d} done</span>` : ''}</div></div>`;
}

function render() {
  if (dragging) { renderLater = true; return; }
  let v = view.tab, l = v === 'list' && getL(view.list);
  if (v === 'list' && !l) v = view.tab = 'projects';
  const keep = document.activeElement && document.activeElement.id === 'addin' ? $('#addin').value : null;
  $('#back').hidden = v !== 'list';
  $('#menu').hidden = v !== 'list';
  $('#hero').innerHTML = heroHtml(v, l);
  main.innerHTML = v === 'today' ? todayView() : v === 'list' ? listView(l) : projectsView();
  if (keep !== null && $('#addin')) { $('#addin').value = keep; $('#addin').focus(); }
  document.querySelectorAll('.nav [data-tab]').forEach(b => b.setAttribute('aria-current', b.dataset.tab === (v === 'list' ? 'projects' : v) ? 'page' : 'false'));
  const n = dueCount(); $('#badge').textContent = n; $('#badge').hidden = !n;
  document.title = v === 'list' ? l.name + ' · MyTasks' : 'MyTasks';
}

function go(tab, list = null) {
  const wasList = view.tab === 'list';
  view = { tab, list };
  if (tab === 'list' && !wasList) hpush('list');
  else if (tab !== 'list' && wasList && history.state && history.state.mt === 'list') { ignorePop = true; try { history.back(); } catch (_) { ignorePop = false; } }
  render();
  main.scrollTop = 0;
}

function hpush(mt) { try { history.pushState({ mt }, ''); } catch (_) {} }

/* ---------- Toast ---------- */
let toastTimer = 0;
function toast(msg, action, fn) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action ? `<button>${esc(action)}</button>` : '');
  if (action) t.querySelector('button').onclick = () => { t.classList.remove('on'); fn(); };
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), action ? 5000 : 2200);
}

/* ---------- Bottom sheets ---------- */
let sheetOpen = false, onClose = null, ignorePop = false;
function sheet(html, cb) {
  const s = $('#sheet');
  s.onclick = null; s.innerHTML = html; s.hidden = false; $('#scrim').hidden = false; s.scrollTop = 0;
  if (!sheetOpen) hpush('sheet');
  sheetOpen = true; onClose = cb || null;
}
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  sheetOpen = false;
  const c = onClose; onClose = null;
  try { c && c(); } catch (_) {}
  const s = $('#sheet');
  s.hidden = true; $('#scrim').hidden = true; s.innerHTML = ''; s.onclick = null;
  if (!fromPop && history.state && history.state.mt === 'sheet') { ignorePop = true; try { history.back(); } catch (_) { ignorePop = false; } }
  render();
}
$('#scrim').addEventListener('click', () => closeSheet());
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
addEventListener('popstate', () => {
  if (ignorePop) { ignorePop = false; return; }
  if (sheetOpen) closeSheet(true);
  else if (view.tab === 'list') { view = { tab: 'projects', list: null }; render(); }
});

function askName(label, initial, cb) {
  sheet(`<h2>${esc(label)}</h2><form id="nm" class="add sm" style="margin-top:14px"><input id="nm-in" placeholder="Name" value="${esc(initial || '')}" autocomplete="off" aria-label="Name" maxlength="80"><button aria-label="Save">${I.check}</button></form>`);
  const inp = $('#nm-in'); inp.focus(); inp.select();
  $('#nm').onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; closeSheet(); cb(v); render(); };
}

function listOptions(selected) {
  const groups = projectsSorted().map(p => [p.name, listsOf(p.id)]);
  if (orphanLists().length) groups.push(['Other lists', orphanLists()]);
  return groups.filter(g => g[1].length).map(([n, ls]) => `<optgroup label="${esc(n)}">${ls.map(l => `<option value="${esc(l.id)}"${l.id === selected ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</optgroup>`).join('');
}

/* Task details */
function openTask(id) {
  const t0 = getT(id); if (!t0) return;
  const T = () => getT(id);
  const l = getL(t0.lid);
  sheet(`<div class="where" style="--pc:${colorOfList(l)}"><i></i>${esc(getP(l?.pid)?.name || '')}${l ? ' · ' + esc(l.name) : ''}</div>
<div class="sh-top" style="--pc:${colorOfList(l)}"><button class="chk${t0.done ? ' on' : ''}" id="t-done" aria-label="Mark done"><span>${I.check}</span></button><textarea id="t-title" rows="2" aria-label="Task" maxlength="500">${esc(t0.title)}</textarea><button class="star${t0.star ? ' on' : ''}" id="t-star" aria-pressed="${t0.star}" aria-label="Priority">${I.star}</button></div>
<label class="f"><span>List</span><select id="t-list">${listOptions(t0.lid)}</select></label>
<div class="f"><span>Due date</span><div class="dues"><input type="date" id="t-due" value="${esc(t0.due)}" aria-label="Due date"><button type="button" data-due="0">Today</button><button type="button" data-due="1">Tomorrow</button><button type="button" data-due="7">Next week</button><button type="button" data-due="">No date</button></div></div>
<label class="f"><span>Notes</span><textarea id="t-notes" rows="3" placeholder="Add notes" maxlength="5000">${esc(t0.notes)}</textarea></label>
<div class="f"><span>Subtasks</span><ul id="t-subs"></ul><form id="t-addsub" class="add sm" style="margin-top:8px"><input id="t-subin" placeholder="Add a subtask" autocomplete="off" aria-label="New subtask" maxlength="300"><button aria-label="Add subtask">${I.plus}</button></form></div>
<div class="sh-foot"><button class="danger" id="t-del">Delete task</button><button class="primary" id="t-close">Done</button></div>`);
  const subs = () => {
    $('#t-subs').innerHTML = subsOf(id).map(s => `<li class="${s.done ? 'd' : ''}" style="--pc:${colorOfList(getL(T()?.lid))}"><button class="chk sm${s.done ? ' on' : ''}" data-s="${esc(s.id)}" aria-label="${s.done ? 'Mark not done' : 'Mark done'}"><span>${I.check}</span></button><input value="${esc(s.text)}" data-st="${esc(s.id)}" aria-label="Subtask" maxlength="300"><button class="x" data-sx="${esc(s.id)}" aria-label="Remove subtask">${I.x}</button></li>`).join('');
  };
  subs();
  const saveTitle = () => { const t = T(); if (!t) return; const v = $('#t-title').value.replace(/\s*\n\s*/g, ' ').trim(); if (v && v !== t.title) change(set('tasks', id, { title: v })); };
  const saveNotes = () => { const t = T(); if (!t) return; const v = $('#t-notes').value; if (v !== t.notes) change(set('tasks', id, { notes: v })); };
  $('#t-title').addEventListener('change', saveTitle);
  $('#t-title').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#t-notes').addEventListener('change', saveNotes);
  $('#t-star').onclick = e => { const t = T(); change(set('tasks', id, { star: !t.star })); e.currentTarget.classList.toggle('on', T().star); e.currentTarget.setAttribute('aria-pressed', T().star); };
  $('#t-done').onclick = e => { const t = T(); setDone(t, !t.done); e.currentTarget.classList.toggle('on', T().done); };
  $('#t-list').onchange = e => { const to = getL(e.target.value); if (!to) return; change(set('tasks', id, { lid: to.id, order: maxOrder(tasksOf(to.id)) + 1 })); toast('Moved to ' + to.name); };
  const setDue = v => { change(set('tasks', id, { due: v })); $('#t-due').value = v; };
  $('#t-due').onchange = e => setDue(isDate(e.target.value) ? e.target.value : '');
  $('#sheet').querySelectorAll('[data-due]').forEach(b => b.onclick = () => setDue(b.dataset.due === '' ? '' : plus(+b.dataset.due)));
  $('#t-subs').onclick = e => {
    const a = e.target.closest('[data-s]'), r = e.target.closest('[data-sx]');
    if (a) { const s = D.subs.find(s => s.id === a.dataset.s); if (s) change(set('subs', s.id, { done: !s.done })); subs(); }
    if (r) { change(del('subs', r.dataset.sx)); subs(); }
  };
  $('#t-subs').addEventListener('change', e => { const s = D.subs.find(s => s.id === e.target.dataset.st); const v = e.target.value.trim(); if (s && v && v !== s.text) change(set('subs', s.id, { text: v })); });
  $('#t-addsub').onsubmit = e => { e.preventDefault(); const v = $('#t-subin').value.trim(); if (!v) return; change(add('subs', { id: nid('s'), tid: id, text: v, done: false, order: maxOrder(subsOf(id)) + 1 })); $('#t-subin').value = ''; subs(); $('#t-subin').focus(); };
  let armed = false;
  $('#t-del').onclick = e => { if (!armed) { armed = true; e.currentTarget.textContent = 'Tap again to delete'; return; } const t = T(); closeSheet(); if (t) deleteTask(t); };
  $('#t-close').onclick = () => { saveTitle(); saveNotes(); closeSheet(); };
  onClose = () => { saveTitle(); saveNotes(); };
}

/* Project and list menus */
function projectMenu(pid) {
  const p = getP(pid); if (!p) return;
  sheet(`<h2>${esc(p.name)}</h2><ul class="menu"><li><button data-m="rename">${I.pen}Rename</button></li><li><button data-m="color">${I.paint}Change colour</button></li><li><button data-m="list">${I.plus}New list</button></li><li><button data-m="del" class="danger">${I.trash}<span>Delete project</span></button></li></ul>`);
  let armed = false;
  $('#sheet').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const m = b.dataset.m;
    if (m === 'rename') askName('Rename project', p.name, v => change(set('projects', p.id, { name: v })));
    else if (m === 'list') newList(p.id);
    else if (m === 'color') colorPicker(p);
    else if (m === 'del') {
      const n = listsOf(p.id).reduce((a, l) => a + tasksOf(l.id).length, 0);
      if (!armed) { armed = true; b.querySelector('span').textContent = n ? `Tap again: deletes ${listsOf(p.id).length} lists and ${n} tasks` : 'Tap again to delete'; return; }
      change(...listsOf(p.id).flatMap(deleteListOps), del('projects', p.id));
      closeSheet(); toast('Project deleted');
    }
  };
}
function colorPicker(p) {
  sheet(`<h2>Colour for ${esc(p.name)}</h2><div class="swatches" style="margin-top:16px">${COLORS.map(c => `<button style="--sw:${c}" data-c="${c}" aria-pressed="${okColor(p.color).toUpperCase() === c}" aria-label="Colour ${c}"></button>`).join('')}</div>`);
  $('#sheet').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; change(set('projects', p.id, { color: b.dataset.c })); closeSheet(); };
}
function listMenu(lid) {
  const l = getL(lid); if (!l) return;
  const popts = projectsSorted().map(p => `<option value="${esc(p.id)}"${p.id === l.pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  sheet(`<h2>${esc(l.name)}</h2><ul class="menu"><li><button data-m="rename">${I.pen}Rename list</button></li><li><button data-m="del" class="danger">${I.trash}<span>Delete list</span></button></li></ul><label class="f"><span>Project</span><select id="l-proj">${popts}</select></label>`);
  $('#l-proj').onchange = e => { change(set('lists', l.id, { pid: e.target.value, order: maxOrder(listsOf(e.target.value)) + 1 })); toast('Moved to ' + (getP(e.target.value)?.name || '')); };
  let armed = false;
  $('#sheet').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'rename') askName('Rename list', l.name, v => change(set('lists', l.id, { name: v })));
    else if (b.dataset.m === 'del') {
      const n = tasksOf(l.id).length;
      if (!armed) { armed = true; b.querySelector('span').textContent = n ? `Tap again: deletes ${n} tasks too` : 'Tap again to delete'; return; }
      change(...deleteListOps(l)); closeSheet(); go('projects'); toast('List deleted');
    }
  };
}
function newList(pid) {
  const p = getP(pid);
  askName('New list in ' + (p ? p.name : 'project'), '', name => {
    const l = { id: nid('l'), pid, name, order: maxOrder(listsOf(pid)) + 1 };
    change(add('lists', l)); go('list', l.id);
  });
}
function newProject() {
  askName('New project', '', name => {
    const p = { id: nid('p'), name, color: COLORS[D.projects.length % COLORS.length], order: maxOrder(D.projects) + 1 };
    const l = { id: nid('l'), pid: p.id, name: 'Tasks', order: 1 };
    change(add('projects', p), add('lists', l)); render(); main.scrollTop = main.scrollHeight;
    toast('Project added with a first list');
  });
}

/* ---------- Voice quick add ---------- */
const WD = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const MO = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12, janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, 'décembre': 12, decembre: 12 };
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const B = '(?=[\\s,.!?]|$)';

function parseVoice(raw, fallbackLid) {
  let s = ' ' + String(raw || '').replace(/\s+/g, ' ') + ' ', due = '', star = false, lid = null;
  s = s.replace(/^\s*(please\s+|s'il te pla[iî]t\s+)?(add|remind me to|new task|create|put|ajoute[rz]?|rajoute[rz]?|rappelle-moi de|nouvelle t[âa]che)\s+(a\s+task\s+|une\s+t[âa]che\s+)?(to\s+)?/i, ' ');
  const before = s;
  s = s.replace(new RegExp('[ ,]+(it\'?s\\s+|c\'est\\s+)?(very\\s+|tr[èe]s\\s+)?(important|urgent|high priority|priority|starred|prioritaire)' + B, 'ig'), ' ');
  star = s !== before;
  const PRE = '[ ,]+(?:to|in|on|into|under|for|dans|à|a|sur|pour|en)\\s+(?:my\\s+|the\\s+|ma\\s+|mon\\s+|la\\s+|le\\s+|les\\s+|liste\\s+)?';
  const lists = D.lists.slice().sort((a, b) => b.name.length - a.name.length);
  for (const l of lists) {
    const re = new RegExp(PRE + reEsc(l.name) + "(?:'?s)?(?:\\s+list|\\s+liste)?" + B, 'i');
    if (re.test(s)) { lid = l.id; s = s.replace(re, ' '); break; }
  }
  if (!lid) {
    const ps = D.projects.slice().sort((a, b) => b.name.length - a.name.length);
    for (const p of ps) {
      const re = new RegExp(PRE + reEsc(p.name) + "(?:'?s)?(?:\\s+project|\\s+projet)?" + B, 'i');
      const ls = listsOf(p.id);
      if (ls.length && re.test(s)) { lid = (ls.find(l => /^(inbox|to ?do|tasks)$/i.test(l.name)) || ls[0]).id; s = s.replace(re, ' '); break; }
    }
  }
  const dueRe = [
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+|pour\s+)?(today|tonight|aujourd'hui|ce soir)(?=[\s,.!?]|$)/i, () => plus(0)],
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+|pour\s+)?(the day after tomorrow|apr[èe]s-demain)(?=[\s,.!?]|$)/i, () => plus(2)],
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+|pour\s+)?(tomorrow|demain)(?=[\s,.!?]|$)/i, () => plus(1)],
    [/[ ,]+(?:due\s+|by\s+|for\s+|pour\s+)?(next week|la semaine prochaine)(?=[\s,.!?]|$)/i, () => plus(7)],
    [/[ ,]+(?:in|dans)\s+(\d{1,2}|a|one|two|three|un|deux|trois)\s+(days?|jours?)(?=[\s,.!?]|$)/i, m => plus({ a: 1, one: 1, un: 1, two: 2, deux: 2, three: 3, trois: 3 }[m[1].toLowerCase()] || +m[1])],
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+|this\s+|next\s+|pour\s+|ce\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)(?:\s+prochain)?(?=[\s,.!?]|$)/i, m => { const k = WD[m[1].toLowerCase()]; return plus((k - new Date().getDay() + 7) % 7 || 7); }],
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+|pour\s+|le\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th|er)?\s+(?:of\s+)?([a-zéû]+)(?=[\s,.!?]|$)/i, m => monthDay(m[2], m[1])],
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+)?([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?=[\s,.!?]|$)/i, m => monthDay(m[1], m[2])],
    [/[ ,]+(?:due\s+|by\s+|on\s+|for\s+|pour\s+|le\s+)(?:the\s+)?(\d{1,2})(?:st|nd|rd|th|er)?(?=[\s,.!?]|$)/i, m => nextDay(+m[1])]
  ];
  for (const [re, f] of dueRe) {
    const m = s.match(re);
    if (m) { const v = f(m); if (v) { due = v; s = s.replace(re, ' '); break; } }
  }
  let title = s.replace(/\s+/g, ' ').trim().replace(/^[,.;:!?\s]+|[,.;:!?\s]+$/g, '');
  title = title.charAt(0).toUpperCase() + title.slice(1);
  return { title, due, star, lid: lid || fallbackLid || inboxId() };
}
function monthDay(mName, day) {
  const mo = MO[String(mName).toLowerCase()]; const d = +day;
  if (!mo || d < 1 || d > 31) return '';
  const now = new Date(); let y = now.getFullYear();
  const cand = new Date(y, mo - 1, d, 12);
  if (cand.getMonth() !== mo - 1) return '';
  if (ymd(cand) < plus(0)) y++;
  return y + '-' + pad(mo) + '-' + pad(d);
}

function nextDay(d) {
  if (d < 1 || d > 31) return '';
  const now = new Date();
  for (let i = 0; i < 3; i++) {
    const c = new Date(now.getFullYear(), now.getMonth() + i, d, 12);
    if (c.getDate() === d && ymd(c) >= plus(0)) return ymd(c);
  }
  return '';
}
/* Voice: record until you tap stop, then Gemini (through the sheet's script)
   either fills in tasks to check before saving, or answers a question. */
let rec = null, recStream = null, recTimer = 0;
const MAX_REC_SECONDS = 180;

function b64(buf) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// Converts the recording to 16 kHz mono WAV, which every Gemini model reads.
async function toWav(blob) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const audio = await ac.decodeAudioData(await blob.arrayBuffer());
    ac.close && ac.close();
    const rate = 16000, len = Math.max(1, Math.ceil(audio.duration * rate));
    const off = new OfflineAudioContext(1, len, rate);
    const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return { audio: b64(buf), mime: 'audio/wav' };
  } catch (_) {
    return { audio: b64(await blob.arrayBuffer()), mime: (blob.type || 'audio/webm').split(';')[0] };
  }
}

async function askAi(req) {
  if (queue.length) { try { await flush(); } catch (_) {} }
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 90000);
  try {
    const r = await fetch(conn.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ t: conn.t, ai: req }), signal: ctl.signal });
    const j = await r.json();
    if (!j.ok) return { error: j.error === 'auth' ? 'auth' : 'ai', detail: j.error };
    return j.ai || { error: 'old-script' };
  } catch (e) {
    return { error: navigator.onLine === false ? 'offline' : 'reach', detail: String(e && e.message || e) };
  } finally { clearTimeout(to); }
}

function aiErrorText(r) {
  return {
    'no-key': 'Voice needs a one-time setup: in your sheet, open To-do app › Set up voice (AI key).',
    'bad-key': 'Gemini didn\'t accept the saved key. In your sheet, open To-do app › Set up voice (AI key) and paste it again.',
    'old-script': 'Your sheet\'s script needs the latest version before voice can work.',
    'offline': 'You\'re offline. Try again when you have a connection.',
    'reach': 'I couldn\'t reach your sheet. Check your connection and try again.',
    'auth': 'This phone needs to connect to your sheet again (Settings).',
    'empty': 'I didn\'t catch anything. Try again.'
  }[r.error] || 'Gemini couldn\'t handle that just now. Try again in a moment.';
}

function openVoice() {
  if (!D.lists.length) { toast('Make a project first, in Projects'); go('projects'); return; }
  const fallback = view.tab === 'list' ? view.list : null;
  const canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  sheet(`<h2>Talk to MyTasks</h2>
<p class="hint">Add tasks or ask about them, like "what's due next week?". Take your time: I listen until you tap stop.</p>
<button class="micbig" id="v-mic" aria-label="Start recording"><span></span><span></span>${I.mic}</button>
<p class="vstate" id="v-state">${canRec ? 'Tap the mic to start' : 'Type your request below'}</p>
<form id="v-form" class="add sm"><input id="v-text" placeholder="Or type it here" autocomplete="off" aria-label="Type a request" maxlength="2000"><button aria-label="Send">${I.right}</button></form>
<div id="v-out"></div>`, stopRec);
  const st = $('#v-state'), mic = $('#v-mic'), out = $('#v-out');
  if (!canRec) { mic.disabled = true; mic.style.opacity = .45; }

  const busy = msg => { st.textContent = msg; mic.disabled = true; out.innerHTML = ''; };
  const ready = msg => { st.textContent = msg; mic.disabled = !canRec; mic.classList.remove('on'); mic.setAttribute('aria-label', 'Start recording'); };

  async function run(req) {
    if (!conn) {
      if (req.text) return showLocal(req.text);
      ready('Connect your sheet in Settings to use voice.'); return;
    }
    busy('Thinking…');
    const r = await askAi({ ...req, listId: fallback || '' });
    if (r.error) {
      ready('');
      out.innerHTML = `<div class="answer warn">${esc(aiErrorText(r))}</div>`;
      if (req.text && (r.error === 'no-key' || r.error === 'old-script')) showLocal(req.text, true);
      return;
    }
    ready('Tap the mic to say more');
    show(r);
  }

  function show(r) {
    let html = r.heard ? `<p class="heard">I heard: “${esc(r.heard)}”</p>` : '';
    if (r.answer) html += `<div class="answer">${esc(r.answer).replace(/\n/g, '<br>')}</div>`;
    if (r.kind === 'add' && r.tasks.length) {
      html += r.tasks.map((t, i) => `<div class="pv" data-i="${i}">
 <label class="row"><span>Task</span><input type="text" class="v-title" value="${esc(t.title)}" maxlength="500"></label>
 <label class="row"><span>List</span><select class="v-list">${listOptions(getL(t.listId) ? t.listId : (fallback || inboxId()))}</select></label>
 <label class="row"><span>Due</span><input type="date" class="v-due" value="${esc(t.due)}"></label>
 <div class="row"><span>Priority</span><button type="button" class="tog v-star" aria-pressed="${t.star}">${I.star}<b>${t.star ? 'Starred' : 'Normal'}</b></button></div>
 ${t.notes ? `<label class="row"><span>Notes</span><textarea class="v-notes" rows="2" maxlength="5000">${esc(t.notes)}</textarea></label>` : ''}
 ${t.subtasks.length ? `<div class="row"><span>Steps</span><ul class="v-subs">${t.subtasks.map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
 <button type="button" class="v-skip ghost" style="padding:4px 0">${I.x}Leave this one out</button>
</div>`).join('') + `<button class="primary wide" id="v-add" style="margin-top:14px">${r.tasks.length > 1 ? `Add ${r.tasks.length} tasks` : 'Add task'}</button>`;
    }
    out.innerHTML = html;
    out.querySelectorAll('.v-star').forEach(b => b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.querySelector('b').textContent = on ? 'Starred' : 'Normal'; });
    out.querySelectorAll('.v-skip').forEach(b => b.onclick = () => {
      b.closest('.pv').remove();
      const n = out.querySelectorAll('.pv').length, add = $('#v-add');
      if (!n) add.remove(); else add.textContent = n > 1 ? `Add ${n} tasks` : 'Add task';
    });
    const addBtn = $('#v-add');
    if (addBtn) addBtn.onclick = () => {
      let n = 0, last = '';
      out.querySelectorAll('.pv').forEach(card => {
        const title = card.querySelector('.v-title').value.trim(); if (!title) return;
        const lid = card.querySelector('.v-list').value, due = card.querySelector('.v-due').value;
        const t = r.tasks[+card.dataset.i];
        const row = addTask(lid, title, { due: isDate(due) ? due : '', star: card.querySelector('.v-star').getAttribute('aria-pressed') === 'true', notes: card.querySelector('.v-notes')?.value || '' });
        t.subtasks.forEach((s, k) => change(add('subs', { id: nid('s'), tid: row.id, text: s, done: false, order: k + 1 })));
        n++; last = getL(lid)?.name || '';
      });
      closeSheet();
      toast(n > 1 ? `Added ${n} tasks` : n ? 'Added to ' + last : 'Nothing added');
    };
  }

  // Without the AI (demo, or not set up yet): the simple word rules.
  function showLocal(text, keepMsg) {
    const p = parseVoice(text, fallback);
    if (!p.title) return;
    const r = { kind: 'add', heard: '', answer: '', tasks: [{ title: p.title, listId: p.lid, due: p.due, notes: '', star: p.star, subtasks: [] }] };
    const msg = keepMsg ? out.innerHTML : '';
    show(r);
    if (msg) out.insertAdjacentHTML('afterbegin', msg);
    ready(keepMsg ? '' : 'Sample mode: simple matching, no AI.');
  }

  $('#v-form').onsubmit = e => { e.preventDefault(); const v = $('#v-text').value.trim(); if (v) run({ text: v }); };

  mic.onclick = async () => {
    if (rec) { stopRec(true); return; }
    if (!conn) { ready('Connect your sheet in Settings to use voice. You can type to try it with sample tasks.'); return; }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (_) { ready('The microphone is blocked. Allow it for this app in your browser settings.'); return; }
    const chunks = [];
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    rec = new MediaRecorder(recStream, type ? { mimeType: type } : undefined);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      const send = rec && rec._send; rec = null;
      recStream && recStream.getTracks().forEach(t => t.stop()); recStream = null;
      clearInterval(recTimer);
      if (!send || !chunks.length) { if (sheetOpen) ready('Tap the mic to start'); return; }
      busy('Getting it ready…');
      const blob = new Blob(chunks, { type: chunks[0].type || type || 'audio/webm' });
      run(await toWav(blob));
    };
    rec.start(1000);
    mic.classList.add('on'); mic.setAttribute('aria-label', 'Stop recording'); out.innerHTML = '';
    const t0 = Date.now();
    const tick = () => { const s = Math.round((Date.now() - t0) / 1000); st.textContent = `Listening… ${Math.floor(s / 60)}:${pad(s % 60)} · tap to stop`; if (s >= MAX_REC_SECONDS) stopRec(true); };
    tick(); recTimer = setInterval(tick, 500);
  };
}
function stopRec(send) {
  if (!rec) return;
  rec._send = send === true;
  try { rec.stop(); } catch (_) {}
}

/* ---------- Settings ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function openSettings() {
  const synced = load(K.synced, 0);
  const when = synced ? new Date(synced).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const sheetCard = conn
    ? `<div class="card"><h3>Google Sheet</h3><p><span class="ok">Connected.</span> Last synced: ${esc(when)}.${queue.length ? ` ${queue.length} changes waiting to save.` : ''}</p>${syncState.msg === 'Reconnect' ? '<p>The connection code changed. Open your sheet and use To-do app, then Connect phone, to connect again.</p>' : ''}${problemHtml()}<div class="row2"><button class="secondary" id="s-sync">Sync now</button><button class="danger" id="s-off">Disconnect</button></div></div>`
    : `<div class="card"><h3>Connect your Google Sheet</h3><p>Right now you see sample tasks. To use your own:</p><ol class="steps"><li>Open your ToDo App sheet on a computer.</li><li>Click the <b>To-do app</b> menu, then <b>Connect phone</b>.</li><li>Scan the code with this phone's camera.</li></ol></div>`;
  sheet(`<h2>Settings</h2>${sheetCard}
<div class="card"><h3>Your name</h3><p>For the greeting on Today.</p><input type="text" id="s-name" value="${esc(prefs.name)}" placeholder="Your first name" maxlength="40" style="margin-top:8px"></div>
<div class="card"><h3>Look</h3><div class="seg" style="margin-top:8px">${['auto', 'light', 'dark'].map(x => `<button data-theme="${x}" aria-pressed="${prefs.theme === x}">${{ auto: 'Match phone', light: 'Light', dark: 'Dark' }[x]}</button>`).join('')}</div></div>
${standalone ? '' : `<div class="card"><h3>Put it on your home screen</h3>${installEvt ? '<div class="row2"><button class="primary" id="s-inst">Install MyTasks</button></div>' : '<p>In Chrome, tap the ⋮ menu, then <b>Add to Home screen</b>. On iPhone, tap Share, then <b>Add to Home Screen</b>.</p>'}</div>`}
<p class="hint" style="text-align:center;margin-top:18px">MyTasks ${VERSION}</p>`);
  $('#s-name').onchange = e => { prefs.name = e.target.value.trim(); save(K.prefs, prefs); render(); };
  $('#sheet').querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { prefs.theme = b.dataset.theme; save(K.prefs, prefs); applyTheme(); $('#sheet').querySelectorAll('[data-theme]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  if ($('#s-inst')) $('#s-inst').onclick = async () => { installEvt.prompt(); try { await installEvt.userChoice; } catch (_) {} installEvt = null; closeSheet(); };
  if ($('#s-sync')) $('#s-sync').onclick = () => { closeSheet(); flush(); };
  let armed = false;
  if ($('#s-off')) $('#s-off').onclick = e => {
    if (!armed) { armed = true; e.currentTarget.textContent = queue.length ? `Tap again: ${queue.length} unsaved changes are lost` : 'Tap again to disconnect'; return; }
    conn = null; queue = [];
    [K.conn, K.queue, K.data, K.synced].forEach(k => localStorage.removeItem(k));
    D = normalize(load(K.demo, null) || demoData());
    setSync('demo'); closeSheet(); toast('Disconnected. Showing sample tasks.');
  };
}
function problemHtml() {
  if (!problem) return '';
  if (problem.kind === 'reach') return `<p><b>Not syncing yet.</b> The app can't reach your sheet's script. One setting fixes it, on a computer:</p>
<ol class="fix"><li>Open the ToDo App sheet, then <b>Extensions</b> › <b>Apps Script</b>.</li><li>Press <b>Deploy</b> › <b>Manage deployments</b>, then the pencil icon.</li><li>Set <b>Version</b> to <b>New version</b>, <b>Execute as</b> to <b>Me</b>, and <b>Who has access</b> to <b>Anyone</b>.</li><li>Press <b>Deploy</b>, then come back and press <b>Sync now</b>.</li></ol>
<p class="why">Details: ${esc(problem.text)}</p>`;
  return `<p><b>Not syncing yet.</b> Your sheet's script answered with an error. Tell Claude what it says:</p><p class="why">${esc(problem.text)}</p>`;
}
function applyTheme() {
  if (prefs.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', prefs.theme);
}

/* ---------- Connecting from the sheet's link ---------- */
function readConnectLink() {
  const m = location.hash.match(/^#connect=([A-Za-z0-9_\-+/=]+)$/);
  if (!m) return null;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  try {
    let b = m[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const o = JSON.parse(decodeURIComponent(escape(atob(b))));
    if (typeof o.u === 'string' && /^https:\/\/script\.google\.com\/[A-Za-z0-9_\-./]+\/exec$/.test(o.u) && typeof o.t === 'string' && /^[A-Za-z0-9]{16,128}$/.test(o.t)) return { u: o.u, t: o.t };
  } catch (_) {}
  toast('That connection link is not valid');
  return null;
}
function confirmConnect(c) {
  sheet(`<h2>Connect to your sheet?</h2><p class="hint">This links MyTasks on this phone to the Google Sheet you scanned the code from. Your tasks will load from it and every change will be saved there.</p>${conn ? '<p class="hint">It replaces the sheet this phone is connected to now.</p>' : ''}<div class="sh-foot"><button class="secondary" id="c-no">Cancel</button><button class="primary" id="c-yes">Connect</button></div>`);
  $('#c-no').onclick = () => closeSheet();
  $('#c-yes').onclick = () => {
    conn = c; save(K.conn, conn); queue = []; save(K.queue, queue);
    D = emptyData(); save(K.data, D);
    closeSheet(); setSync('busy'); toast('Connecting…'); flush();
  };
}

/* ---------- Events ---------- */
main.addEventListener('click', e => {
  const goBtn = e.target.closest('[data-go]');
  if (goBtn) { openSettings(); return; }
  const a = e.target.closest('[data-act]');
  if (a) {
    const li = a.closest('[data-id]'), t = getT(li.dataset.id); if (!t) return;
    if (a.dataset.act === 'done') {
      const on = !t.done;
      li.classList.toggle('done', on);
      if (on && !reduce) li.classList.add('pop');
      setDone(t, on);
      setTimeout(render, reduce ? 0 : 420);
    } else if (a.dataset.act === 'star') { change(set('tasks', t.id, { star: !t.star })); render(); }
    else openTask(t.id);
    return;
  }
  const L = e.target.closest('[data-list]'); if (L) { go('list', L.dataset.list); return; }
  const NL = e.target.closest('[data-newlist]'); if (NL) { newList(NL.dataset.newlist); return; }
  const PM = e.target.closest('[data-pmenu]'); if (PM) { projectMenu(PM.dataset.pmenu); return; }
  if (e.target.closest('#newproj')) newProject();
});
main.addEventListener('submit', e => {
  if (e.target.id !== 'addf') return;
  e.preventDefault();
  const v = $('#addin').value.trim(); if (!v || !getL(view.list)) return;
  addTask(view.list, v);
  $('#addin').value = '';
  render();
  $('#addin').focus();
});
main.addEventListener('toggle', e => { if (e.target.matches('.donebox')) { prefs.showDone = e.target.open; save(K.prefs, prefs); } }, true);

/* Drag to reorder (handle) and arrow keys */
function commitOrder(ul) {
  const ids = [...ul.children].map(r => r.dataset.id), ops = [];
  ids.forEach((id, i) => { const t = getT(id); if (t && Number(t.order) !== i + 1) ops.push(set('tasks', id, { order: i + 1 })); });
  if (ops.length) change(...ops);
}
main.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if (!g) return;
  e.preventDefault();
  const r = g.closest('li'), ul = r.parentNode;
  dragging = true; r.classList.add('drag');
  try { g.setPointerCapture(e.pointerId); } catch (_) {}
  let raf = 0, lastY = e.clientY;
  const scroll = () => { const mb = main.getBoundingClientRect(); if (lastY < mb.top + 50) main.scrollTop -= 8; else if (lastY > mb.bottom - 120) main.scrollTop += 8; raf = requestAnimationFrame(scroll); };
  raf = requestAnimationFrame(scroll);
  const move = ev => {
    lastY = ev.clientY;
    let before = null;
    for (const o of ul.children) { if (o === r) continue; const b = o.getBoundingClientRect(); if (lastY < b.top + b.height / 2) { before = o; break; } }
    if (before !== r.nextSibling && before !== r) ul.insertBefore(r, before);
  };
  const up = () => {
    cancelAnimationFrame(raf);
    g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
    r.classList.remove('drag'); dragging = false;
    commitOrder(ul); render(); renderLater = false;
  };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
});
main.addEventListener('keydown', e => {
  const g = e.target.closest('.grip'); if (!g || !/^Arrow(Up|Down)$/.test(e.key)) return;
  e.preventDefault();
  const li = g.closest('li'), ul = li.parentNode, id = li.dataset.id;
  const sib = e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling; if (!sib) return;
  ul.insertBefore(li, e.key === 'ArrowUp' ? sib : sib.nextSibling);
  commitOrder(ul); render();
  main.querySelector(`[data-id="${CSS.escape(id)}"] .grip`)?.focus();
});

document.querySelectorAll('.nav [data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
$('#mic').onclick = openVoice;
$('#back').onclick = () => go('projects');
$('#menu').onclick = () => listMenu(view.list);
$('#gear').onclick = openSettings;
$('#sync').onclick = openSettings;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && conn) { render(); flush(); } });
addEventListener('online', () => { if (conn) flush(); });
setInterval(() => { if (conn && document.visibilityState === 'visible' && !sheetOpen && !dragging) flush(); }, 120000);

/* ---------- Start ---------- */
applyTheme();
if (conn) { D = normalize(load(K.data, null)); for (const o of queue) applyOp(D, o); }
else D = normalize(load(K.demo, null) || demoData());
setSync(conn ? 'busy' : 'demo');
render();
const link = readConnectLink();
if (link) confirmConnect(link);
if (conn) flush();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

window.__mytasks = { parseVoice, get data() { return D; }, get queue() { return queue; } };
})();
