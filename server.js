// Tactics Forever remake: arena server.
// Serves the game, takes ship submissions and runs the winner-stays-on ladder.
// No npm dependencies: plain Node 18+.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const TF = require('./public/sim.js');

const PORT = +process.env.PORT || 8080;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const SEED_PRESETS = process.env.SEED_PRESETS !== '0';   // start the ladder with the house ships
const REQUEUE_LOSERS = process.env.REQUEUE_LOSERS !== '0'; // losers go to the back of the queue
const MAX_QUEUE = +process.env.MAX_QUEUE || 100;
const PUBLIC_URL = process.env.PUBLIC_URL || '';          // shown on the projector, e.g. http://192.168.1.10:8080
const PUB = path.join(__dirname, 'public');
const FILE = path.join(DATA, 'state.json');
const RULES = 2; // bump when part data or the grid changes
fs.mkdirSync(DATA, { recursive: true });

// ---------- ship sanitising ----------
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v) || 0));
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
function clean(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.blocks)) throw new Error('No ship in the request');
  const seen = new Set(), blocks = [];
  for (const b of d.blocks.slice(0, TF.G * TF.G)) {
    if (!b || !TF.PIECES[b.t]) continue;
    const x = num(b.x, 0, TF.G - 1), y = num(b.y, 0, TF.G - 1), k = x + ',' + y;
    if (seen.has(k)) continue; seen.add(k);
    const c = { x, y, t: b.t, r: num(b.r, 0, 3) };
    if (b.m && TF.WEAPONS[b.m] && TF.isArmour(b.t)) { c.m = b.m; c.mr = num(b.mr, 0, 3); }
    blocks.push(c);
  }
  return {
    id: crypto.randomUUID(),
    name: str(d.name, 24) || 'Unnamed', motto: str(d.motto, 40), by: str(d.by, 24) || 'Anonymous',
    c1: HEX.test(d.c1) ? d.c1 : '#9aa7b5', c2: HEX.test(d.c2) ? d.c2 : '#3ddc6a',
    spd: num(d.spd, 0, 100), dist: num(d.dist, 0, 100), mode: TF.MODES[d.mode] ? d.mode : TF.modeOf({ dist: +d.dist || 0 }), blocks,
  };
}

// ---------- state ----------
function fresh() {
  const q = SEED_PRESETS ? TF.PRESETS.map(p => ({ ...clean(p), by: 'House' })) : [];
  return { v: RULES, champ: q.shift() || null, streak: 0, queue: q, log: [], st: {}, n: 0, pending: null };
}
let S;
try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { S = null; }
// a saved ladder from older rules (different parts and grid) can't be replayed, so start fresh
if (!S || S.v !== RULES) { if (S) console.log('Saved ladder uses older rules; starting a fresh one'); S = fresh(); }
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S)); fs.renameSync(FILE + '.tmp', FILE); }
    catch (e) { console.error('Could not save state:', e.message); }
  }, 200);
}

function promote() { if (!S.champ && S.queue.length) { S.champ = S.queue.shift(); S.streak = 0; } }
function nextFight() {
  promote();
  if (!S.pending && S.champ && S.queue.length) {
    S.pending = { id: crypto.randomUUID(), seed: (S.n * 7919 + 1013 + crypto.randomInt(1e6)) >>> 0, champ: S.champ, chal: S.queue.shift() };
    save();
  }
  return S.pending;
}
function rec(ship, key) { const s = S.st[ship.name] = S.st[ship.name] || { w: 0, l: 0, best: 0, by: ship.by }; s[key]++; s.by = ship.by; }
function settle(id) {
  const p = S.pending;
  if (!p || p.id !== id) return false;
  const B = TF.run(p.champ, p.chal, p.seed); // the server re-runs the fight, so the result can't be faked
  const champWon = B.win === 0, win = champWon ? p.champ : p.chal, lose = champWon ? p.chal : p.champ;
  rec(win, 'w'); rec(lose, 'l'); S.n++;
  S.log.unshift({ n: S.n, a: p.champ, b: p.chal, w: win.name, t: +B.t.toFixed(1), why: B.why, seed: p.seed });
  S.log = S.log.slice(0, 50);
  S.streak = champWon ? S.streak + 1 : 1;
  S.champ = win;
  S.st[win.name].best = Math.max(S.st[win.name].best, S.streak);
  if (REQUEUE_LOSERS && !S.queue.some(q => q.name === lose.name)) S.queue.push(lose);
  S.pending = null; save();
  return true;
}
function publicState() {
  return { champ: S.champ, streak: S.streak, queue: S.queue, log: S.log, st: S.st, n: S.n,
    pending: S.pending ? { champ: S.pending.champ.name, chal: S.pending.chal.name } : null, publicUrl: PUBLIC_URL };
}

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const lastSubmit = new Map();
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); }
function body(req) {
  return new Promise((ok, bad) => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 64e3) { bad(new Error('Request too large')); req.destroy(); } });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { bad(new Error('Bad JSON')); } });
  });
}
function isAdmin(req) {
  const k = String(req.headers['x-admin-key'] || '');
  return ADMIN_KEY && k.length === ADMIN_KEY.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(ADMIN_KEY));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/state' && req.method === 'GET') { promote(); return send(res, 200, publicState()); }
    if (p === '/api/next' && req.method === 'POST') { const f = nextFight(); return send(res, 200, { fight: f || null }); }
    if (p === '/api/done' && req.method === 'POST') { const b = await body(req); settle(String(b.id || '')); return send(res, 200, publicState()); }
    if (p === '/api/ships' && req.method === 'POST') {
      const ip = req.socket.remoteAddress, now = Date.now();
      if (now - (lastSubmit.get(ip) || 0) < 5000) return send(res, 429, { error: 'Slow down: one submission every 5 seconds' });
      const ship = clean((await body(req)).ship), v = TF.validate(ship);
      if (v.errs.length) return send(res, 400, { error: 'Ship not valid: ' + v.errs[0] });
      lastSubmit.set(ip, now);
      if (S.champ && S.champ.name === ship.name && S.champ.by === ship.by) return send(res, 409, { error: 'That ship is the current champion. Rename it to enter a new version.' });
      const i = S.queue.findIndex(q => q.name === ship.name);
      if (i >= 0) S.queue[i] = ship; // resubmitting the same name updates the queued design
      else { if (S.queue.length >= MAX_QUEUE) return send(res, 503, { error: 'The queue is full, try again later' }); S.queue.push(ship); }
      promote(); save();
      const pos = S.queue.findIndex(q => q.id === ship.id) + 1;
      return send(res, 200, { ok: true, position: pos, replaced: i >= 0, champion: S.champ && S.champ.id === ship.id });
    }
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return send(res, 403, { error: 'Admin key required (set ADMIN_KEY on the server)' });
      const b = req.method === 'POST' ? await body(req) : {};
      if (p === '/api/admin/reset') { S = b.empty ? { ...fresh(), champ: null, queue: [] } : fresh(); save(); return send(res, 200, publicState()); }
      if (p === '/api/admin/remove') { S.queue = S.queue.filter(q => q.name !== b.name); if (S.champ && S.champ.name === b.name) { S.champ = null; S.streak = 0; S.pending = null; promote(); } save(); return send(res, 200, publicState()); }
      if (p === '/api/admin/skip') { if (S.pending) { S.queue.unshift(S.pending.chal); S.pending = null; save(); } return send(res, 200, publicState()); }
      return send(res, 404, { error: 'Unknown admin action' });
    }
    if (p.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    if (p === '/show/') { res.writeHead(301, { location: '/show' }); return res.end(); }
    // static files; /show is the projector view of the same page
    let f = p === '/' || p === '/show' ? 'index.html' : p.slice(1);
    const full = path.join(PUB, path.normalize(f));
    if (!full.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(data);
    });
  } catch (e) { send(res, 400, { error: e.message }); }
});
server.listen(PORT, () => console.log(`Tactics Forever arena on :${PORT}  (players: /  projector: /show)`));
