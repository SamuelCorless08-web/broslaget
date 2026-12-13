// Stockholmskriget – webbklienten. Servern bestämmer allt; klienten visar läget och skickar drag.
import { MAP, TERRITORY, CONTINENT, NEIGHBORS } from '/shared/map.js';

const $ = s => document.querySelector(s);
const socket = io();
const SVGNS = 'http://www.w3.org/2000/svg';
const STORE = 'broslaget-session';
const SYM = { bro: '🌉', farja: '⛴️', tag: '🚆', joker: '⭐' };
const SYM_NAME = { bro: 'Bro', farja: 'Färja', tag: 'Tåg', joker: 'Joker' };

let state = null;          // senaste {lobby, you, game}
let sel = { from: null, to: null };
let placeAmount = 1;
let attackDice = 3;
let chosenCards = new Set();
let autoOcc = null;
let popAnchor = null;   // området som rutan vid kartan pekar på

const urlCode = new URLSearchParams(location.search).get('rum');
const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
$('#in-name').value = saved?.name || '';

// ---------- hjälpfunktioner ----------
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 3500);
}
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function mix(hex, amount) { // ljusa upp en färg
  const n = parseInt(hex.slice(1), 16), m = x => Math.round(x + (255 - x) * amount);
  return `rgb(${m(n >> 16)},${m((n >> 8) & 255)},${m(n & 255)})`;
}
function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); }
function send(type, data = {}) {
  socket.emit('action', { type, ...data }, res => { if (!res?.ok) toast(res?.error || 'Något gick fel.'); });
}

// ---------- start / rum ----------
function remember(code, token) { localStorage.setItem(STORE, JSON.stringify({ code, token, name: $('#in-name').value.trim() })); }
function enterRoom(res) {
  if (!res.ok) { $('#start-error').textContent = res.error; return; }
  remember(res.code, res.token);
  history.replaceState(null, '', `?rum=${res.code}`);
}
function myName() {
  const n = $('#in-name').value.trim();
  if (!n) { $('#start-error').textContent = 'Skriv ditt namn först.'; $('#in-name').focus(); return null; }
  return n;
}
$('#btn-create').onclick = () => { const name = myName(); if (name) socket.emit('create', { name }, enterRoom); };
$('#btn-join').onclick = () => { const name = myName(); if (name) socket.emit('join', { code: urlCode, name }, enterRoom); };
$('#btn-join-code').onclick = () => { const name = myName(); if (name) socket.emit('join', { code: $('#in-code').value.trim(), name }, enterRoom); };
// startskärmen: tryck var som helst för att komma till huvudmenyn
const splash = $('#splash');
function hideSplash(sound) {
  if (splash.classList.contains('gone')) return;
  splash.classList.add('gone');
  setTimeout(() => splash.classList.add('hidden'), 450);
  if (sound) startSound();
}
splash.addEventListener('click', () => hideSplash(true));
splash.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') hideSplash(true); });
document.addEventListener('keydown', e => { if (!splash.classList.contains('gone') && (e.key === 'Enter' || e.key === ' ')) hideSplash(true); });
$('#btn-rules').onclick = () => $('#rules').classList.remove('hidden');
$('#btn-rules-close').onclick = () => $('#rules').classList.add('hidden');
$('#rules').onclick = e => { if (e.target.id === 'rules') $('#rules').classList.add('hidden'); };
$('#in-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btn-join-code').click(); });
$('#in-name').addEventListener('keydown', e => { if (e.key === 'Enter') (urlCode ? $('#btn-join') : $('#btn-create')).click(); });
function startSound() {
  const ac = audio(); if (!ac) return;
  try {
    if (ac.state === 'suspended') ac.resume();
    const now = ac.currentTime;
    for (const [f, t0] of [[392, 0], [523, .09], [659, .18], [784, .27]]) {
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = 'square'; o.frequency.value = f;
      v.gain.setValueAtTime(.0001, now + t0); v.gain.exponentialRampToValueAtTime(.08, now + t0 + .02); v.gain.exponentialRampToValueAtTime(.001, now + t0 + .22);
      o.connect(v).connect(ac.destination); o.start(now + t0); o.stop(now + t0 + .25);
    }
  } catch {}
}

if (urlCode) { $('#join-box').classList.remove('hidden'); $('#join-code').textContent = urlCode.toUpperCase(); $('#btn-create').textContent = 'Skapa ett eget rum istället'; $('#btn-create').classList.remove('primary'); }

socket.on('connect', () => {
  // försök återansluta till samma plats om vi har varit med i rummet förut
  const s = JSON.parse(localStorage.getItem(STORE) || 'null');
  const code = urlCode || s?.code;
  if (s?.token && code && s.code === code.toUpperCase()) {
    socket.emit('join', { code, token: s.token, name: s.name }, res => { if (!res.ok) { show('screen-start'); } else hideSplash(false); });
  } else show('screen-start');
});
socket.on('kicked', () => { localStorage.removeItem(STORE); state = null; show('screen-start'); toast('Du togs bort från rummet.'); });

// ---------- lobby ----------
$('#btn-copy').onclick = async () => {
  const inp = $('#share-link'); inp.select();
  try { await navigator.clipboard.writeText(inp.value); toast('Länken är kopierad!'); } catch { document.execCommand('copy'); }
};
$('#sel-timer').onchange = e => socket.emit('settings', { turnSeconds: Number(e.target.value) });
$('#btn-bot').onclick = () => socket.emit('addBot');
$('#btn-start').onclick = () => socket.emit('start', {}, res => { if (!res.ok && res.error) $('#lobby-error').textContent = res.error; });
$('#btn-lobby').onclick = () => socket.emit('backToLobby');
function leaveRoom() {
  socket.emit('leave', {}, () => { localStorage.removeItem(STORE); location.href = location.pathname; });
}
$('#btn-leave').onclick = leaveRoom;
$('#btn-menu').onclick = leaveRoom;
$('#btn-leave-game').onclick = () => { if (confirm('Vill du lämna spelet? En datorspelare tar över din plats.')) leaveRoom(); };

const PLAYER_COLORS = ['#d7263d', '#1b6fd8', '#f0a202', '#2e9e44', '#8e44ad', '#00a6a6'];
function renderLobby(lobby, you) {
  show('screen-lobby');
  $('#lobby-code').textContent = lobby.code;
  $('#share-link').value = `${location.origin}${location.pathname}?rum=${lobby.code}`;
  const host = lobby.hostId === you;
  $('#lobby-members').innerHTML = lobby.members.map(m => `<li><span class="dot" style="background:${m.color}"></span>${esc(m.name)}${m.id === lobby.hostId ? ' 👑' : ''}${m.bot ? ' 🤖' : ''}${m.id === you ? ' <span class="muted">(du)</span>' : ''}${!m.online ? ' <span class="muted">(frånkopplad)</span>' : ''}${host && m.id !== you ? `<button class="kick" data-id="${m.id}">✕</button>` : ''}</li>`).join('');
  for (const b of document.querySelectorAll('.kick')) b.onclick = () => socket.emit('kick', { id: b.dataset.id });
  const me = lobby.members.find(m => m.id === you);
  const used = new Set(lobby.members.filter(m => m.id !== you).map(m => m.color));
  $('#color-pick').innerHTML = PLAYER_COLORS.filter(c => !used.has(c)).map(c => `<button title="Välj färg" style="background:${c}" class="${me?.color === c ? 'sel' : ''}" data-c="${c}"></button>`).join('');
  for (const b of document.querySelectorAll('#color-pick button')) b.onclick = () => socket.emit('setColor', { color: b.dataset.c });
  $('#host-controls').classList.toggle('hidden', !host);
  $('#guest-wait').classList.toggle('hidden', host);
  $('#sel-timer').value = String(lobby.turnSeconds);
  $('#btn-bot').disabled = lobby.members.length >= 6;
  $('#btn-start').disabled = lobby.members.length < 2;
}

// ---------- kartan ----------
const svg = $('#map');
const [VX, VY, VW, VH] = MAP.viewBox;
let view = { x: VX - 20, y: VY - 20, w: VW + 40, h: VH + 40 };
const full = { ...view };
const MIN_W = 22; // hur långt man kan zooma in (kartenheter i bredd), ungefär ett par kvarter

// kartans koordinater bygger på longitud/latitud (se skiss/verktyg/build.py), så baskartan kan läggas exakt under
const GEO = (() => { const lon0 = 17.972, lat0 = 59.364, lon1 = 18.168, cs = Math.cos(59.33 * Math.PI / 180); return { lon0, lat0, cs, k: 1000 / ((lon1 - lon0) * cs) }; })();
const tilesEl = $('#tiles');
const tileCache = new Map();
let tileZ = null;
// OpenStreetMaps egna kartrutor: gratis utan nyckel, kräver att man skriver ut källan (se #attrib)
const tileUrl = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
function screenOf(v = view) {
  const cw = svg.clientWidth, ch = svg.clientHeight, s = Math.min(cw / v.w, ch / v.h);
  return { cw, ch, s, ox: cw / 2 - (v.x + v.w / 2) * s, oy: ch / 2 - (v.y + v.h / 2) * s };
}
function drawTiles() {
  const { cw, ch, s, ox, oy } = screenOf();
  if (!cw || !ch) return;
  const uLon = GEO.cs * GEO.k; // kartenheter per längdgrad
  const z = Math.max(10, Math.min(19, Math.round(Math.log2(360 * uLon * s / 256))));
  const n = 2 ** z, R = Math.PI / 180;
  const tx = lon => (lon + 180) / 360 * n;
  const ty = lat => (1 - Math.log(Math.tan(lat * R) + 1 / Math.cos(lat * R)) / Math.PI) / 2 * n;
  const lonOf = x => x / n * 360 - 180;
  const latOf = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) / R;
  const X = lon => ox + (lon - GEO.lon0) * uLon * s, Y = lat => oy + (GEO.lat0 - lat) * GEO.k * s;
  const lonAt = px => GEO.lon0 + (px - ox) / s / uLon, latAt = py => GEO.lat0 - (py - oy) / s / GEO.k;
  const x0 = Math.floor(tx(lonAt(0))), x1 = Math.floor(tx(lonAt(cw))), y0 = Math.floor(ty(latAt(0))), y1 = Math.floor(ty(latAt(ch)));
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 300) return;
  const place = (img, tz, x, y) => {
    const m = 2 ** (z - tz), a = x * m, b = y * m; // tile på annan nivå räknas om till nuvarande nivå
    const l = X(lonOf(a)), r = X(lonOf(a + m)), t = Y(latOf(b)), bt = Y(latOf(b + m));
    img.style.left = l + 'px'; img.style.top = t + 'px'; img.style.width = (r - l + .6) + 'px'; img.style.height = (bt - t + .6) + 'px';
  };
  const keep = new Set(); let allLoaded = true;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const key = `${z}/${x}/${y}`; keep.add(key);
    let img = tileCache.get(key);
    if (!img) {
      img = new Image(); img.alt = ''; img.className = 'tile'; img.draggable = false; img.dataset.t = `${z},${x},${y}`;
      img.onload = () => { img.classList.add('ok'); $('#map-wrap').classList.add('has-tiles'); if (tileZ !== null) drawTiles(); };
      img.src = tileUrl(z, x, y); tileCache.set(key, img);
    }
    if (!img.classList.contains('ok')) allLoaded = false;
    img.style.zIndex = 2; place(img, z, x, y);
    if (img.parentNode !== tilesEl) tilesEl.appendChild(img);
  }
  // gamla rutor från en annan zoomnivå ligger kvar under tills de nya har laddats, så att kartan inte blinkar
  for (const img of [...tilesEl.children]) {
    const [tz, x, y] = img.dataset.t.split(',').map(Number), key = `${tz}/${x}/${y}`;
    if (keep.has(key)) continue;
    if (tz !== z && !allLoaded && img.classList.contains('ok')) { img.style.zIndex = 1; place(img, tz, x, y); }
    else img.remove();
  }
  if (tileCache.size > 500) for (const [k, img] of tileCache) if (!img.parentNode) tileCache.delete(k);
  tileZ = z;
}

// när man zoomar in hålls siffror, namn och linjer ungefär lika stora på skärmen
const scaled = []; // [element, attribut, grundvärde]
let K = 1;
function scaleAttr(e, attr, base) { scaled.push([e, attr, base]); e.setAttribute(attr, base * K); return e; }
function applyScale() {
  const k = Math.min(1.1, (view.w / full.w) ** 0.8);
  const fo = Math.min(.72, .25 + .47 * Math.sqrt(view.w / full.w)); // områdena blir mer genomskinliga ju närmare man kommer
  const foS = String($('#map-wrap').classList.contains('has-tiles') ? Math.round(fo * 50) / 50 : .7);
  if (layers.terr.getAttribute('fill-opacity') !== foS) layers.terr.setAttribute('fill-opacity', foS);
  if (Math.abs(k - K) < .002) return;
  K = k;
  for (const [e, attr, base] of scaled) e.setAttribute(attr, base * K);
  for (const p of layers.patterns) p.setAttribute('patternTransform', `rotate(45) scale(${K})`);
  for (const t of MAP.territories) {
    const tr = `translate(${t.x} ${t.y}) scale(${K}) translate(${-t.x} ${-t.y})`;
    t.badge.setAttribute('transform', tr); t.label.setAttribute('transform', tr);
  }
  if (state?.game) drawArrow(state.game, lastShown);
}
// Under själva dragningen/zoomningen flyttas bara den färdiga bilden (snabbt, grafikkortet gör jobbet).
// Kartan ritas om på riktigt först när man släpper, annars blir det hackigt på äldre datorer.
let drawnView = null;
function previewView() {
  if (!drawnView) return applyView();
  const a = screenOf(drawnView), b = screenOf(view), f = b.s / a.s;
  const t = `translate(${b.ox - f * a.ox}px, ${b.oy - f * a.oy}px) scale(${f})`;
  svg.style.transform = t; tilesEl.style.transform = t;
  clearTimeout(previewView.t); previewView.t = setTimeout(applyView, 160);
}
function applyView() {
  clearTimeout(previewView.t);
  svg.style.transform = ''; tilesEl.style.transform = '';
  drawnView = { ...view };
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  drawTiles();
  if (layers.terr) applyScale();
  placePop();
}
window.addEventListener('resize', () => drawTiles());

const layers = {};
function buildMap() {
  el('rect', { x: -2000, y: -2000, width: 5000, height: 5000, fill: '#a9cfe4', class: 'fallback' }, svg);
  el('path', { d: MAP.land, fill: '#e9e4d6', stroke: '#c9c1aa', 'stroke-width': .6, 'fill-rule': 'evenodd', class: 'fallback' }, svg);
  const defs = el('defs', {}, svg);
  layers.terr = el('g', {}, svg);
  layers.tint = el('g', { 'pointer-events': 'none' }, svg);
  layers.cont = el('g', { 'pointer-events': 'none' }, svg);
  layers.links = el('g', { 'pointer-events': 'none' }, svg);
  layers.arrow = el('g', { 'pointer-events': 'none' }, svg);
  layers.badges = el('g', {}, svg);
  for (const t of MAP.territories) {
    const p = el('path', { d: t.d, class: 'terr', 'fill-rule': 'evenodd', 'data-id': t.id }, layers.terr);
    t.el = p;
  }
  // kontinentens kant ritas bara på insidan av den egna kontinenten (klipps), så två grannar
  // aldrig täcker varandra: man ser en mörk gränslinje med varje kontinents färg på sin egen sida
  // hela kontinenten får ljusa ränder i sin färg, så man ser kontinenten men ändå ägarens färg mellan ränderna
  layers.patterns = [];
  for (const [c, d] of Object.entries(MAP.continentOutlines)) {
    const pat = el('pattern', { id: `pat-${c}`, patternUnits: 'userSpaceOnUse', width: 9, height: 9, patternTransform: 'rotate(45)' }, defs);
    el('rect', { x: 0, y: 0, width: 2.2, height: 9, fill: mix(CONTINENT[c].color, .3), 'fill-opacity': .7 }, pat);
    layers.patterns.push(pat);
    el('path', { d, fill: `url(#pat-${c})`, 'fill-rule': 'evenodd' }, layers.tint);
  }
  for (const [c, d] of Object.entries(MAP.continentOutlines)) {
    const clip = el('clipPath', { id: `clip-${c}` }, defs);
    el('path', { d, 'clip-rule': 'evenodd' }, clip);
    const g = el('g', { 'clip-path': `url(#clip-${c})` }, layers.cont);
    scaleAttr(el('path', { d, fill: 'none', stroke: CONTINENT[c].color, 'stroke-linejoin': 'round' }, g), 'stroke-width', 12);
    scaleAttr(el('path', { d, fill: 'none', stroke: '#1d2a33', 'stroke-linejoin': 'round', 'stroke-opacity': .85 }, g), 'stroke-width', 2.4);
  }
  for (const l of MAP.links) {
    if (l.type === 'bridge') {
      const [[x1, y1], [x2, y2]] = l.p; const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, e = 5;
      const a = { x1: x1 - dx / L * e, y1: y1 - dy / L * e, x2: x2 + dx / L * e, y2: y2 + dy / L * e };
      scaleAttr(el('line', { ...a, stroke: '#4a3b2e' }, layers.links), 'stroke-width', 5);
      scaleAttr(el('line', { ...a, stroke: '#e8dcc0' }, layers.links), 'stroke-width', 1.8);
    } else if (l.type === 'ferry') {
      const [[x1, y1], [x2, y2]] = l.p; const mx = (x1 + x2) / 2 + (y2 - y1) * .15, my = (y1 + y2) / 2 - (x2 - x1) * .15;
      const d = `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
      scaleAttr(el('path', { d, fill: 'none', stroke: '#1d5f8a', 'stroke-opacity': .5 }, layers.links), 'stroke-width', 4);
      scaleAttr(el('path', { d, fill: 'none', stroke: '#fff', 'stroke-dasharray': '6 5' }, layers.links), 'stroke-width', 2);
    } else if (l.type === 'train') {
      const a = TERRITORY[l.a], b = TERRITORY[l.b];
      const rail = d => { scaleAttr(el('path', { d, fill: 'none', stroke: '#2b2b2b' }, layers.links), 'stroke-width', 5); scaleAttr(el('path', { d, fill: 'none', stroke: '#fff', 'stroke-dasharray': '5 4' }, layers.links), 'stroke-width', 2.2); };
      rail(`M${a.x - 12},${a.y} C${a.x - 80},${a.y - 10} 60,${a.y - 60} -20,${a.y - 70}`);
      rail(`M${b.x + 12},${b.y} C${b.x + 80},${b.y + 10} 940,${b.y - 40} 1020,${b.y - 50}`);
      const tag = (x, y, anchor, txt) => { const t = el('text', { x, y, class: 'tname', style: `text-anchor:${anchor};font-size:10px` }, layers.links); t.textContent = txt; };
      tag(-14, a.y - 80, 'start', '🚆 Runtåget → Gärdet'); tag(1014, b.y - 60, 'end', 'Stadshagen ← Runtåget 🚆');
    }
  }
  for (const t of MAP.territories) {
    const g = el('g', { class: 'badge', 'data-id': t.id }, layers.badges);
    t.circle = el('circle', { cx: t.x, cy: t.y, r: 10 }, g);
    t.num = el('text', { x: t.x, y: t.y + 3.7 }, g);
    const n = el('text', { x: t.x, y: t.y + 20, class: 'tname' }, layers.badges); n.textContent = t.name;
    t.badge = g; t.label = n;
  }
}
buildMap();
applyView();

// panorera och zooma (dra med musen/fingret, mushjul, eller nyp med två fingrar)
let drag = null, pinch = null;
const touches = new Map();
const mid = () => { const [a, b] = [...touches.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
svg.addEventListener('pointerdown', e => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { svg.setPointerCapture(e.pointerId); } catch {}
  if (touches.size === 2) {
    const m = mid(); pinch = { ...m, v: { ...view }, p: svgPoint({ clientX: m.x, clientY: m.y }) }; drag = null;
  } else if (touches.size === 1) drag = { x: e.clientX, y: e.clientY, v: { ...view }, moved: false };
});
svg.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size >= 2) {
    const m = mid(); view = { ...pinch.v };
    zoomAt(pinch.d / m.d, pinch.p.x, pinch.p.y, true);
    const { s } = screenOf(); view.x -= (m.x - pinch.x) / s; view.y -= (m.y - pinch.y) / s; previewView();
    return;
  }
  showTooltip(e);
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) { drag.moved = true; svg.classList.add('dragging'); }
  if (!drag.moved) return;
  const k = view.w / svg.clientWidth > view.h / svg.clientHeight ? view.w / svg.clientWidth : view.h / svg.clientHeight;
  view.x = drag.v.x - dx * k; view.y = drag.v.y - dy * k; previewView();
});
svg.addEventListener('pointerleave', () => $('#tooltip').classList.add('hidden'));
function endPointer(e) {
  touches.delete(e.pointerId);
  svg.classList.remove('dragging');
  if (pinch) { if (touches.size === 0) { pinch = null; applyView(); } drag = null; return; }
  const wasDrag = drag?.moved; const had = !!drag; drag = null;
  if (wasDrag) applyView();
  if (wasDrag || !had || e.type === 'pointercancel') return;
  const target = document.elementFromPoint(e.clientX, e.clientY);
  const id = target?.closest?.('[data-id]')?.dataset.id;
  if (id) clickTerritory(id);
}
svg.addEventListener('pointerup', endPointer);
svg.addEventListener('pointercancel', endPointer);
function zoomAt(f, cx, cy, noApply) {
  const nw = Math.min(full.w * 1.2, Math.max(MIN_W, view.w * f)); const r = nw / view.w;
  view.x = cx - (cx - view.x) * r; view.y = cy - (cy - view.y) * r; view.w = nw; view.h = view.h * r;
  if (!noApply) applyView();
}
function svgPoint(e) {
  const r = $('#map-wrap').getBoundingClientRect(), { s, ox, oy } = screenOf();
  return { x: (e.clientX - r.left - ox) / s, y: (e.clientY - r.top - oy) / s };
}
svg.addEventListener('wheel', e => { e.preventDefault(); const p = svgPoint(e); zoomAt(e.deltaY > 0 ? 1.12 : 1 / 1.12, p.x, p.y, true); previewView(); }, { passive: false });
$('#z-in').onclick = () => zoomAt(1 / 1.5, view.x + view.w / 2, view.y + view.h / 2);
$('#z-out').onclick = () => zoomAt(1.5, view.x + view.w / 2, view.y + view.h / 2);
$('#z-reset').onclick = () => { view = { ...full }; applyView(); };

function showTooltip(e) {
  const tip = $('#tooltip');
  const id = e.target?.closest?.('[data-id]')?.dataset.id;
  if (!id || !state?.game || drag?.moved) { tip.classList.add('hidden'); return; }
  const g = state.game, t = TERRITORY[id], o = g.players[g.owner[id]];
  tip.innerHTML = `<b>${esc(t.name)}</b> · ${esc(CONTINENT[t.continent].name)}<br>${esc(o.name)}: ${g.armies[id]} trupper`;
  const r = $('#map-wrap').getBoundingClientRect();
  tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px';
  tip.classList.remove('hidden');
}

// ---------- spelets logik i klienten ----------
const myTurn = () => state?.game && state.game.turn === state.game.myIndex && state.game.phase !== 'over';
function reachable(from) {
  const g = state.game, p = g.owner[from], seen = new Set([from]), q = [from];
  while (q.length) for (const n of NEIGHBORS[q.pop()]) if (!seen.has(n) && g.owner[n] === p) { seen.add(n); q.push(n); }
  seen.delete(from); return seen;
}
function targetsFor(from) {
  const g = state.game;
  if (!from) return new Set();
  if (g.phase === 'attack') return new Set(NEIGHBORS[from].filter(n => g.owner[n] !== g.owner[from]));
  if (g.phase === 'fortify') return reachable(from);
  return new Set();
}

function clickTerritory(id) {
  if (!myTurn()) return;
  const g = state.game, mine = g.owner[id] === g.myIndex;
  if (g.phase === 'reinforce') {
    if (!mine) return toast('Placera trupper på dina egna områden.');
    const n = Math.max(1, Math.min(placeAmount, g.reinforcements));
    return send('place', { t: id, n });
  }
  if (g.phase === 'attack' || g.phase === 'fortify') {
    if (sel.from && targetsFor(sel.from).has(id)) {
      sel.to = id;
      if (g.phase === 'attack') attackDice = Math.min(3, g.armies[sel.from] - 1);
      return render();
    }
    if (mine) {
      if (g.armies[id] < 2) { toast(g.phase === 'attack' ? 'Du behöver minst 2 trupper för att anfalla härifrån.' : 'Minst en trupp måste stanna kvar.'); sel = { from: null, to: null }; return render(); }
      sel = { from: sel.from === id ? null : id, to: null }; return render();
    }
    if (g.phase === 'attack') toast('Välj först ett av dina områden som gränsar hit.');
  }
}

function render() {
  if (!state) return;
  const { lobby, game: g, you } = state;
  if (!g) return renderLobby(lobby, you);
  const wasHidden = $('#screen-game').classList.contains('hidden');
  show('screen-game');
  if (wasHidden) applyView(); // kartan måste mätas om när spelvyn blir synlig
  $('#tooltip').classList.add('hidden');
  const cur = g.players[g.turn];
  // kartan
  if (!(sel.from && g.owner[sel.from] === g.myIndex) || !myTurn() || !['attack', 'fortify'].includes(g.phase)) sel = { from: null, to: null };
  shareSelection(g);
  // det som visas: mitt eget val när det är min tur, annars det motståndaren har valt (skickas live från servern)
  const f = g.focus && g.focus.phase === g.phase && g.owner[g.focus.from] === g.turn ? g.focus : null;
  const shown = myTurn() ? sel : { from: f?.from ?? null, to: f?.to ?? null };
  const targets = targetsFor(shown.from);
  for (const t of MAP.territories) {
    const p = g.players[g.owner[t.id]];
    t.el.setAttribute('fill', p.color);
    t.el.classList.toggle('src', t.id === shown.from);
    t.el.classList.toggle('target', targets.has(t.id) && !shown.to);
    t.el.classList.toggle('chosen', t.id === shown.to);
    t.el.classList.toggle('dim', !!shown.from && t.id !== shown.from && (shown.to ? t.id !== shown.to : !targets.has(t.id)));
    t.circle.setAttribute('fill', p.color);
    const old = t.num.textContent; t.num.textContent = g.armies[t.id];
    if (old && old !== String(g.armies[t.id])) { t.badge.classList.remove('flash'); void t.badge.getBBox(); t.badge.classList.add('flash'); }
  }
  drawArrow(g, shown);
  // turrad
  const tb = $('#turn-bar'); tb.style.background = cur.color;
  $('#turn-text').textContent = g.phase === 'over' ? 'Spelet är slut' : (myTurn() ? '🔔 Din tur!' : `${cur.name}s tur`) + ` · runda ${g.round}`;
  tb.classList.toggle('mine', myTurn());
  renderPanel(g);
  renderBattle(g);
  renderBar(g);
  renderPop(g);
  renderCards(g);
  // spelare
  $('#players').innerHTML = '<tr class="muted"><td></td><td></td><td class="num" title="Områden">🗺️</td><td class="num" title="Trupper">⚔️</td><td class="num" title="Trupper nästa tur">➕</td><td class="num" title="Kort">🃏</td></tr>' +
    g.players.map((p, i) => `<tr class="${i === g.turn ? 'cur' : ''} ${p.alive ? '' : 'dead'}"><td><span class="dot" style="background:${p.color}"></span></td><td>${esc(p.name)}${p.bot ? ' 🤖' : ''}${i === g.myIndex ? ' (du)' : ''}${offline(p) ? ' <span class="muted" title="Frånkopplad">💤</span>' : ''}</td><td class="num">${p.territories}</td><td class="num">${p.armies}</td><td class="num">${p.income}</td><td class="num">${p.cardCount}</td></tr>`).join('');
  // slut
  $('#gameover').classList.toggle('hidden', g.phase !== 'over');
  if (g.phase === 'over') {
    const w = g.players[g.winner];
    $('#winner-text').textContent = g.winner === g.myIndex ? '🏆 Du vann! Hela Stockholm är ditt!' : `🏆 ${w.name} vann!`;
    const host = lobby.hostId === you;
    $('#btn-lobby').classList.toggle('hidden', !host);
    $('#gameover-wait').textContent = host ? '' : 'Värden kan starta ett nytt parti.';
  }
}
function offline(p) { const m = state.lobby.members.find(x => x.name === p.name && x.color === p.color); return m && !m.online; }

function renderPanel(g) {
  const P = $('#panel');
  const cur = g.players[g.turn];
  if (g.phase === 'over') { P.innerHTML = '<p class="big">Spelet är slut.</p>'; return; }
  if (!myTurn()) {
    const what = { reinforce: 'placerar trupper', attack: 'anfaller', occupy: 'flyttar in trupper', fortify: 'förflyttar' }[g.phase];
    const f = g.focus && g.focus.phase === g.phase ? g.focus : null;
    const dot = `<span class="dot" style="background:${cur.color}"></span>`;
    let live = '';
    if (f && f.to) live = `<div class="live">${dot} <b>${esc(cur.name)}</b> ${g.phase === 'attack' ? 'anfaller' : 'flyttar trupper'}:<div class="live-big">${esc(TERRITORY[f.from].name)} <span class="arr">➜</span> ${esc(TERRITORY[f.to].name)}</div>${g.phase === 'attack' ? `<span class="muted">${g.armies[f.from]} trupper mot ${g.armies[f.to]}</span>` : ''}</div>`;
    else if (f) live = `<div class="live">${dot} <b>${esc(cur.name)}</b> har valt <b>${esc(TERRITORY[f.from].name)}</b> (${g.armies[f.from]} trupper)<br><span class="muted">${g.phase === 'attack' ? 'och väljer vad som ska anfallas (streckade områden)…' : 'och väljer vart trupperna ska…'}</span></div>`;
    P.innerHTML = `<p class="big">Väntar på ${esc(cur.name)}…</p><p class="muted">${esc(cur.name)} ${what}.</p>${live}`;
    return;
  }
  const meCards = g.myCards.length;
  if (g.phase === 'reinforce') {
    placeAmount = Math.max(1, Math.min(placeAmount, g.reinforcements));
    P.innerHTML = `<p class="big">Du har ${g.reinforcements} trupper att placera</p>
      ${meCards >= 5 ? '<p class="error">Du har 5 kort – byt in tre först (nedan).</p>' : ''}
      <p><b>1.</b> Välj hur många du vill lägga:</p>
      <div class="picker"><button data-d="-1" ${placeAmount <= 1 ? 'disabled' : ''}>−</button><span class="pick-big">${placeAmount}</span><button data-d="1" ${placeAmount >= g.reinforcements ? 'disabled' : ''}>+</button></div>
      <div class="btns"><button data-s="1">1</button><button data-s="half">Hälften</button><button data-s="all">Alla (${g.reinforcements})</button></div>
      <p><b>2.</b> Klicka på ditt område på kartan där de ska stå.</p>
      <p class="muted">Du kan dela upp dem på flera områden.</p>`;
    for (const b of P.querySelectorAll('[data-d]')) b.onclick = () => { placeAmount += Number(b.dataset.d); render(); };
    for (const b of P.querySelectorAll('[data-s]')) b.onclick = () => { const v = b.dataset.s; placeAmount = v === 'all' ? g.reinforcements : v === 'half' ? Math.ceil(g.reinforcements / 2) : 1; render(); };
    return;
  }
  if (g.phase === 'attack') {
    let h = '<p class="big">Anfall!</p>';
    if (!sel.from) h += '<p>Klicka på ett av dina områden (minst 2 trupper) som du vill anfalla från.</p>';
    else if (!sel.to) h += `<p>Från <b>${esc(TERRITORY[sel.from].name)}</b> (${g.armies[sel.from]}). Klicka på en fiende med gul streckad kant.</p>`;
    else {
      const enemy = g.players[g.owner[sel.to]];
      h += `<div class="versus">
          <div class="side"><span class="dot" style="background:${g.players[g.myIndex].color}"></span><b>${esc(TERRITORY[sel.from].name)}</b><span class="n">${g.armies[sel.from]}</span></div>
          <div class="vs">⚔️</div>
          <div class="side"><span class="dot" style="background:${enemy.color}"></span><b>${esc(TERRITORY[sel.to].name)}</b><span class="n">${g.armies[sel.to]}</span></div>
        </div>
        <div class="attack-btns">
          <button id="b-blitz" class="big-btn blitz">⚡ Blitz!</button>
          <button id="b-cancel" class="linkish">Välj ett annat mål</button>
        </div>`;
    }
    h += `<div class="btns"><button id="b-endatk" class="wide">Klar med anfall ➜ förflytta</button></div>`;
    P.innerHTML = h;
    if ($('#b-cancel')) $('#b-cancel').onclick = () => { sel = { from: null, to: null }; render(); };
    if ($('#b-blitz')) $('#b-blitz').onclick = () => doAttack(true);
    $('#b-endatk').onclick = () => { sel = { from: null, to: null }; send('endAttack'); };
    return;
  }
  if (g.phase === 'occupy') {
    const { from, to, min, max } = g.occupy;
    if (min === max) { const k = `${g.round}:${to}`; if (autoOcc !== k) { autoOcc = k; send('occupy', { n: max }); } P.innerHTML = '<p class="big">Flyttar in…</p>'; return; }
    P.innerHTML = `<p class="big">🎉 Du tog ${esc(TERRITORY[to].name)}!</p><p class="muted">Hur många trupper flyttar in?</p>
      ${picker(min, max)}
      <button id="b-occ" class="primary big-btn">Flytta in</button>`;
    bindPicker(min, max);
    $('#b-occ').onclick = () => send('occupy', { n: pickVal });
    return;
  }
  if (g.phase === 'fortify') {
    let h = '<p class="big">Förflytta (en gång)</p>';
    if (!sel.from) h += '<p>Klicka på ett eget område att flytta från, eller avsluta turen.</p>';
    else if (!sel.to) h += `<p>Från <b>${esc(TERRITORY[sel.from].name)}</b>. Klicka på ett eget område som hänger ihop (gul streckad kant).</p>`;
    else {
      const max = g.armies[sel.from] - 1;
      h += `<p><b>${esc(TERRITORY[sel.from].name)}</b> ➜ <b>${esc(TERRITORY[sel.to].name)}</b></p>
        ${picker(1, max)}
        <button id="b-fort" class="primary big-btn">Flytta och avsluta turen</button>
        <button id="b-cancel" class="linkish">Välj något annat</button>`;
    }
    h += '<div class="btns"><button id="b-end" class="wide">Avsluta turen utan att flytta</button></div>';
    P.innerHTML = h;
    if ($('#b-fort')) {
      bindPicker(1, g.armies[sel.from] - 1);
      $('#b-fort').onclick = () => { send('fortify', { from: sel.from, to: sel.to, n: pickVal }); sel = { from: null, to: null }; };
      $('#b-cancel').onclick = () => { sel = { from: null, to: null }; render(); };
    }
    $('#b-end').onclick = () => { sel = { from: null, to: null }; send('endTurn'); };
  }
}

let pickVal = 1;
function picker(min, max) {
  pickVal = max;
  return `<div class="picker"><button data-p="-1" class="round">−</button><span id="pick-n" class="pick-n">${max}</span><button data-p="1" class="round">+</button></div>
    <div class="pick-quick"><button data-q="min">Minst (${min})</button><button data-q="max" class="sel">Alla (${max})</button></div>`;
}
function bindPicker(min, max) {
  const upd = () => {
    $('#pick-n').textContent = pickVal;
    for (const b of document.querySelectorAll('[data-q]')) b.classList.toggle('sel', (b.dataset.q === 'min' && pickVal === min) || (b.dataset.q === 'max' && pickVal === max));
  };
  for (const b of document.querySelectorAll('[data-p]')) b.onclick = () => { pickVal = Math.min(max, Math.max(min, pickVal + Number(b.dataset.p))); upd(); };
  for (const b of document.querySelectorAll('[data-q]')) b.onclick = () => { pickVal = b.dataset.q === 'min' ? min : max; upd(); };
}

function doAttack(blitz) {
  const from = sel.from, to = sel.to;
  socket.emit('action', { type: 'attack', from, to, dice: attackDice, blitz }, res => {
    if (!res?.ok) return toast(res?.error || 'Något gick fel.');
    const g = state.game;
    if (res.result.conquered) sel = { from: null, to: null };
    else if (g && g.armies[from] < 2) sel = { from: null, to: null };
    render();
  });
}

function renderBattle(g) {
  const b = g.lastBattle, B = $('#battle');
  if (!b || !b.dice) { B.innerHTML = ''; return; }
  const att = g.players[g.owner[b.from]];
  B.innerHTML = `<div class="box"><b>${esc(TERRITORY[b.from].name)} ➜ ${esc(TERRITORY[b.to].name)}</b>${b.blitz ? ` · blitz, ${b.rounds} kast` : ''}
    <div class="dice">${b.dice.a.map(d => `<span class="die a" style="background:${att.color}">${d}</span>`).join('')}</div>
    <div class="dice">${b.dice.d.map(d => `<span class="die d">${d}</span>`).join('')}</div>
    Anfallaren förlorade ${b.attackerLost}, försvararen ${b.defenderLost}.${b.conquered ? ' <b>Erövrat!</b>' : ''}</div>`;
}

function renderCards(g) {
  const C = $('#cards-box'); const cards = g.myCards;
  if (!cards.length) { C.innerHTML = ''; chosenCards.clear(); return; }
  for (const i of [...chosenCards]) if (i >= cards.length) chosenCards.delete(i);
  const canTrade = myTurn() && (g.phase === 'reinforce' || (g.phase === 'attack' && cards.length >= 5));
  C.innerHTML = `<h4>Dina kort (nästa byte ger ${g.nextTrade} trupper)</h4><div class="cards">${cards.map((c, i) => `<div class="cardx ${chosenCards.has(i) ? 'sel' : ''}" data-i="${i}"><span class="sym">${SYM[c.sym]}</span>${c.t ? esc(TERRITORY[c.t].name) : 'Joker'}<span class="muted">${SYM_NAME[c.sym]}</span></div>`).join('')}</div>
    ${canTrade ? `<button id="b-trade" class="primary" ${chosenCards.size === 3 ? '' : 'disabled'}>Byt in 3 kort</button>` : '<p class="muted">Kort byts in i början av din tur. Tre lika eller tre olika.</p>'}`;
  for (const d of C.querySelectorAll('.cardx')) d.onclick = () => { const i = Number(d.dataset.i); chosenCards.has(i) ? chosenCards.delete(i) : chosenCards.size < 3 && chosenCards.add(i); render(); };
  if ($('#b-trade')) $('#b-trade').onclick = () => { send('trade', { cards: [...chosenCards] }); chosenCards.clear(); };
}

// timer
setInterval(() => {
  const g = state?.game, t = $('#timer');
  if (!g?.turnDeadline || g.phase === 'over') { t.textContent = ''; return; }
  const s = Math.max(0, Math.round((g.turnDeadline - Date.now()) / 1000));
  t.textContent = `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  t.classList.toggle('low', s <= 15);
}, 250);

// legend
$('#legend').innerHTML = MAP.continents.map(c => `<li><span class="dot" style="background:${c.color}"></span>${esc(c.name)} <b>+${c.bonus}</b> <span class="muted">(${c.territories.length} områden)</span></li>`).join('') +
  '<li class="muted">🌉 bro · ⛴️ färja (streckad) · 🚆 Runtåget Stadshagen–Gärdet</li>';

// chatt
$('#chat-form').onsubmit = e => { e.preventDefault(); const v = $('#chat-in').value.trim(); if (v) socket.emit('chat', { text: v }); $('#chat-in').value = ''; };
socket.on('chat', m => {
  const li = document.createElement('li'); li.innerHTML = `<b style="color:${m.color}">${esc(m.name)}:</b> ${esc(m.text)}`;
  $('#chat').prepend(li);
});

let lastTurnKey = null;
socket.on('state', s => {
  const wasTurn = myTurn();
  const prev = state?.game;
  state = s;
  if (prev && s.game && s.game.lastBattle && JSON.stringify(s.game.lastBattle) !== JSON.stringify(prev.lastBattle) && !s.game.lastBattle.conquered) kaboom(false);
  if (prev && s.game) detectConquests(prev, s.game);
  if (myTurn() && !wasTurn) placeAmount = 1;
  render();
  const g = s.game;
  if (g && g.phase !== 'over') {
    const key = `${g.round}:${g.turn}`;
    if (lastTurnKey !== null && key !== lastTurnKey) announceTurn(g);
    if (lastTurnKey === null && myTurn()) announceTurn(g);
    lastTurnKey = key;
  } else lastTurnKey = null;
  if (!wasTurn && myTurn()) { document.title = '🔔 Din tur – Stockholmskriget'; } else if (!myTurn()) document.title = 'Stockholmskriget';
});

// för felsökning i webbläsarens konsol
window.broslaget = { get state() { return state; } };

// stor skylt mitt på skärmen när turen går över till nästa spelare
function announceTurn(g) {
  const cur = g.players[g.turn], mine = g.turn === g.myIndex;
  const box = $('#turn-announce');
  box.innerHTML = mine
    ? `<div class="ta-card mine" style="border-color:${cur.color}"><div class="ta-small">Runda ${g.round}</div><div class="ta-big">🔔 DIN TUR!</div><div class="ta-small">Placera dina trupper</div></div>`
    : `<div class="ta-card" style="border-color:${cur.color}"><div class="ta-small">Runda ${g.round}</div><div class="ta-big"><span class="dot" style="background:${cur.color}"></span> ${esc(cur.name)}s tur</div></div>`;
  box.classList.remove('hidden');
  clearTimeout(announceTurn.t);
  announceTurn.t = setTimeout(() => box.classList.add('hidden'), mine ? 3000 : 2000);
  box.onclick = () => box.classList.add('hidden');
  if (mine) { beep(); try { navigator.vibrate?.(300); } catch {} }
}
function beep() {
  try {
    const ac = audio(); if (!ac) return;
    for (const [f, t0] of [[660, 0], [880, .18]]) {
      const o = ac.createOscillator(), v = ac.createGain();
      o.frequency.value = f; v.gain.setValueAtTime(.15, ac.currentTime + t0); v.gain.exponentialRampToValueAtTime(.001, ac.currentTime + t0 + .3);
      o.connect(v).connect(ac.destination); o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + .3);
    }
  } catch {}
}

// ---------- visa live vad den som har turen gör ----------
let lastShared = '';
function shareSelection(g) {
  if (!myTurn() || !['attack', 'fortify'].includes(g.phase)) { lastShared = ''; return; }
  const key = `${g.phase}:${sel.from}:${sel.to}`;
  if (key === lastShared) return;
  lastShared = key;
  socket.emit('select', { from: sel.from, to: sel.to });
}

// pil från valt område till målet (och en kort stund efter ett anfall)
let flashArrow = null; // {from,to,color,until}
let lastShown = { from: null, to: null };
function drawArrow(g, shown) {
  lastShown = shown;
  layers.arrow.replaceChildren();
  let a = null;
  if (shown.from && shown.to) a = { from: shown.from, to: shown.to, color: g.players[g.owner[shown.from]].color, attack: g.phase === 'attack' };
  else if (flashArrow && Date.now() < flashArrow.until) a = flashArrow;
  if (!a) return;
  const k = K; // storleken följer zoomen så att pilen inte blir jättestor när man zoomar in
  const A = TERRITORY[a.from], B = TERRITORY[a.to];
  const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  // ringar runt start och mål syns även när områdena ligger tätt
  el('circle', { cx: A.x, cy: A.y, r: 16 * k, fill: 'none', stroke: '#1d2a33', 'stroke-width': 6 * k }, layers.arrow);
  el('circle', { cx: A.x, cy: A.y, r: 16 * k, fill: 'none', stroke: a.color, 'stroke-width': 3.5 * k }, layers.arrow);
  el('circle', { cx: B.x, cy: B.y, r: 17 * k, fill: '#ffffff88', stroke: '#1d2a33', 'stroke-width': 6 * k }, layers.arrow);
  el('circle', { cx: B.x, cy: B.y, r: 17 * k, fill: 'none', stroke: a.attack !== false ? '#e0182d' : a.color, 'stroke-width': 3.5 * k, class: 'target-ring' }, layers.arrow);
  const x1 = A.x, y1 = A.y, x2 = B.x - ux * 19 * k, y2 = B.y - uy * 19 * k;
  const bend = Math.max(14 * k, Math.min(40 * k, L * .3)), mx = (x1 + x2) / 2 - uy * bend, my = (y1 + y2) / 2 + ux * bend;
  // spetsens riktning = kurvans riktning i slutet
  const tx = x2 - mx, ty = y2 - my, tl = Math.hypot(tx, ty) || 1, hx = tx / tl, hy = ty / tl, s = 11 * k;
  const head = `M${x2 + hx * 4 * k},${y2 + hy * 4 * k} L${x2 - hx * s - hy * s * .6},${y2 - hy * s + hx * s * .6} L${x2 - hx * s + hy * s * .6},${y2 - hy * s - hx * s * .6} Z`;
  const d = `M${x1},${y1} Q${mx},${my} ${x2 - hx * 6 * k},${y2 - hy * 6 * k}`;
  el('path', { d, fill: 'none', stroke: '#1d2a33', 'stroke-width': 9 * k, 'stroke-linecap': 'round' }, layers.arrow);
  el('path', { d, fill: 'none', stroke: a.color, 'stroke-width': 5.5 * k, 'stroke-linecap': 'round', class: 'arrow-line' }, layers.arrow);
  el('path', { d: head, fill: a.color, stroke: '#1d2a33', 'stroke-width': 2 * k, 'stroke-linejoin': 'round' }, layers.arrow);
  if (a.attack !== false) { const t = el('text', { x: (x1 + 2 * mx + x2) / 4, y: (y1 + 2 * my + y2) / 4 + 5 * k, class: 'arrow-icon', style: `font-size:${14 * k}px` }, layers.arrow); t.textContent = '⚔️'; }
}

// när ett område byter ägare: ljud för alla, blink på området och en pil en kort stund
function detectConquests(prev, g) {
  if (prev.players.length !== g.players.length || prev.phase === 'over') return;
  const taken = MAP.territories.filter(t => prev.owner[t.id] !== g.owner[t.id]);
  if (!taken.length || taken.length > 10) return;
  kaboom(true); conquerSound();
  for (const t of taken) { t.el.classList.remove('conquered'); void t.el.getBBox(); t.el.classList.add('conquered'); }
  const b = g.lastBattle;
  if (b && b.conquered && g.owner[b.to] === g.owner[b.from]) {
    flashArrow = { from: b.from, to: b.to, color: g.players[g.owner[b.from]].color, until: Date.now() + 1800 };
    clearTimeout(detectConquests.t); detectConquests.t = setTimeout(render, 1850);
  }
}

// ljud – webbläsare (särskilt iPhone) släpper bara fram ljud efter att man har tryckt någonstans en gång
function audio() {
  try { return (audio.ac ||= new (window.AudioContext || window.webkitAudioContext)()); } catch { return null; }
}
for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, () => { const ac = audio(); if (ac?.state === 'suspended') ac.resume(); }, { passive: true });
function conquerSound() {
  const ac = audio(); if (!ac) return;
  try {
    const now = ac.currentTime;
    // fanfar efter smällen
    for (const [f, t0, dur] of [[523, .35, .14], [659, .47, .14], [784, .59, .35]]) {
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      v.gain.setValueAtTime(.0001, now + t0); v.gain.exponentialRampToValueAtTime(.2, now + t0 + .02); v.gain.exponentialRampToValueAtTime(.001, now + t0 + dur);
      o.connect(v).connect(ac.destination); o.start(now + t0); o.stop(now + t0 + dur + .02);
    }
  } catch {}
}

// ---------- kontroller direkt vid kartan (så man slipper åka upp till sidopanelen) ----------
let popVal = 1, popKey = '';
function popPicker(min, max, key) {
  if (key !== popKey) { popKey = key; popVal = max; }
  popVal = Math.max(min, Math.min(max, popVal));
  return `<div class="pop-picker"><button data-pp="-1" ${popVal <= min ? 'disabled' : ''}>−</button><span class="pop-n">${popVal}</span><button data-pp="1" ${popVal >= max ? 'disabled' : ''}>+</button></div>
    <div class="pop-quick"><button data-pq="${min}">Minst (${min})</button><button data-pq="${max}">Alla (${max})</button></div>`;
}
function bindPopPicker(P) {
  for (const b of P.querySelectorAll('[data-pp]')) b.onclick = () => { popVal += Number(b.dataset.pp); render(); };
  for (const b of P.querySelectorAll('[data-pq]')) b.onclick = () => { popVal = Number(b.dataset.pq); render(); };
}

function renderPop(g) {
  const P = $('#action-pop');
  popAnchor = null;
  if (myTurn() && g.phase === 'attack' && sel.from && sel.to) {
    const enemy = g.players[g.owner[sel.to]], me = g.players[g.myIndex];
    P.innerHTML = `<div class="pop-title">Anfall ${esc(TERRITORY[sel.to].name)}?</div>
      <div class="pop-vs"><div><b style="color:${me.color}">${g.armies[sel.from]}</b>${esc(TERRITORY[sel.from].name)}</div><div style="flex:none">⚔️</div><div><b style="color:${enemy.color}">${g.armies[sel.to]}</b>${esc(TERRITORY[sel.to].name)}</div></div>
      <button id="p-blitz" class="game-btn primary">⚡ Blitz!</button>
      <button id="p-cancel" class="pop-cancel">Avbryt</button>`;
    $('#p-blitz').onclick = () => doAttack(true);
    $('#p-cancel').onclick = () => { sel = { from: null, to: null }; render(); };
    popAnchor = sel.to;
  } else if (myTurn() && g.phase === 'occupy' && g.occupy && g.occupy.min < g.occupy.max) {
    const { to, min, max } = g.occupy;
    P.innerHTML = `<div class="pop-title">🎉 Du tog ${esc(TERRITORY[to].name)}!<br><span style="font-weight:500">Hur många flyttar in?</span></div>
      ${popPicker(min, max, `occ:${g.round}:${to}`)}
      <button id="p-occ" class="game-btn primary">Flytta in</button>`;
    bindPopPicker(P);
    $('#p-occ').onclick = () => send('occupy', { n: popVal });
    popAnchor = to;
  } else if (myTurn() && g.phase === 'fortify' && sel.from && sel.to) {
    const max = g.armies[sel.from] - 1;
    P.innerHTML = `<div class="pop-title">${esc(TERRITORY[sel.from].name)} ➜ ${esc(TERRITORY[sel.to].name)}<br><span style="font-weight:500">Hur många ska flytta?</span></div>
      ${popPicker(1, max, `fort:${sel.from}:${sel.to}`)}
      <button id="p-fort" class="game-btn primary">Flytta</button>
      <button id="p-cancel" class="pop-cancel">Avbryt</button>`;
    bindPopPicker(P);
    $('#p-fort').onclick = () => { send('fortify', { from: sel.from, to: sel.to, n: popVal }); sel = { from: null, to: null }; };
    $('#p-cancel').onclick = () => { sel = { from: null, to: null }; render(); };
    popAnchor = sel.to;
  }
  P.classList.toggle('hidden', !popAnchor);
  placePop();
}
function placePop() {
  const P = $('#action-pop');
  if (!popAnchor || P.classList.contains('hidden')) return;
  const t = TERRITORY[popAnchor], { cw, ch, s, ox, oy } = screenOf();
  const x = ox + t.x * s, y = oy + t.y * s, w = P.offsetWidth, h = P.offsetHeight;
  let left = x + 34; if (left + w > cw - 8) left = x - 34 - w;
  left = Math.max(8, Math.min(cw - w - 8, left));
  const top = Math.max(8, Math.min(ch - h - 8, y - h / 2));
  P.style.left = left + 'px'; P.style.top = top + 'px';
}
function renderBar(g) {
  const B = $('#map-bar');
  let h = '';
  if (myTurn() && g.phase === 'reinforce') {
    h = `<span class="bar-txt">Placera</span><div class="bar-pick"><button data-bd="-1" ${placeAmount <= 1 ? 'disabled' : ''}>−</button><span class="bar-n">${placeAmount}</span><button data-bd="1" ${placeAmount >= g.reinforcements ? 'disabled' : ''}>+</button></div>
      <button data-ball class="game-btn small">Alla (${g.reinforcements})</button><span class="bar-txt">Klicka på ditt område</span>`;
  } else if (myTurn() && g.phase === 'attack') {
    h = `<span class="bar-txt">${sel.from ? 'Klicka på fienden du vill anfalla' : 'Klicka på ditt område att anfalla från'}</span><button id="bar-endatk" class="game-btn small">Klar med anfall ➜</button>`;
  } else if (myTurn() && g.phase === 'fortify') {
    h = `<span class="bar-txt">${sel.from ? 'Klicka dit trupperna ska' : 'Flytta trupper en gång'}</span><button id="bar-end" class="game-btn small">Avsluta turen</button>`;
  }
  B.innerHTML = h; B.classList.toggle('hidden', !h);
  for (const b of B.querySelectorAll('[data-bd]')) b.onclick = () => { placeAmount += Number(b.dataset.bd); render(); };
  const all = B.querySelector('[data-ball]'); if (all) all.onclick = () => { placeAmount = g.reinforcements; render(); };
  if ($('#bar-endatk')) $('#bar-endatk').onclick = () => { sel = { from: null, to: null }; send('endAttack'); };
  if ($('#bar-end')) $('#bar-end').onclick = () => { sel = { from: null, to: null }; send('endTurn'); };
}

// ---------- KABOOM ----------
function kaboom(big) {
  const ac = audio(); if (!ac) return;
  try {
    const now = ac.currentTime, dur = big ? 1.4 : 0.9;
    const out = ac.createGain(); out.gain.value = big ? .9 : .7; out.connect(ac.destination);
    // explosionsbrus som mörknar
    const len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const n = ac.createBufferSource(); n.buffer = buf;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, now); lp.frequency.exponentialRampToValueAtTime(120, now + dur);
    const ng = ac.createGain(); ng.gain.setValueAtTime(.9, now); ng.gain.exponentialRampToValueAtTime(.001, now + dur);
    n.connect(lp).connect(ng).connect(out); n.start(now);
    // djup smäll
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, now); o.frequency.exponentialRampToValueAtTime(32, now + .5);
    og.gain.setValueAtTime(1, now); og.gain.exponentialRampToValueAtTime(.001, now + .7);
    o.connect(og).connect(out); o.start(now); o.stop(now + .75);
  } catch {}
}
