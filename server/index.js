// Stockholmskriget – server. Håller alla rum i minnet och är den enda som avgör vad som händer i spelet.
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createGame, act, autoFinishTurn, botTurn, viewFor, setFocus, PLAYER_COLORS } from './game.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.use(express.static(path.join(root, 'public')));
app.use('/shared', express.static(path.join(root, 'shared')));
app.get('/health', (_req, res) => res.send('ok'));

const server = http.createServer(app);
const io = new Server(server);

const rooms = new Map(); // code -> room
const TIMER_OPTIONS = [0, 60, 90, 120, 180, 300];
const BOT_DELAY = Number(process.env.BOT_DELAY ?? 1200);
const BOT_NAMES = ['Bot-Berit', 'Bot-Bosse', 'Bot-Greta', 'Bot-Sixten', 'Bot-Majken'];

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join(''); } while (rooms.has(c));
  return c;
}
const cleanName = n => String(n || '').replace(/[<>]/g, '').trim().slice(0, 16) || 'Spelare';

function lobbyView(room) {
  return {
    code: room.code, hostId: room.hostId, turnSeconds: room.turnSeconds, started: !!room.game,
    members: room.members.map(m => ({ id: m.id, name: m.name, color: m.color, bot: m.bot, online: m.bot || m.sockets.size > 0 })),
  };
}

function broadcast(room) {
  room.lastActive = Date.now();
  for (const m of room.members) {
    if (m.bot) continue;
    const pi = room.game ? room.game.players.findIndex(p => p.id === m.id) : -1;
    const payload = { lobby: lobbyView(room), you: m.id, game: room.game ? viewFor(room.game, pi) : null };
    for (const sid of m.sockets) io.to(sid).emit('state', payload);
  }
}

// --- turtimer och datorspelare ---
function scheduleTurn(room) {
  clearTimeout(room.timer); clearTimeout(room.botTimer);
  const g = room.game;
  if (!g || g.phase === 'over') { if (g) g.turnDeadline = null; return; }
  const cur = g.players[g.turn];
  if (cur.bot) {
    g.turnDeadline = null;
    room.botTimer = setTimeout(() => {
      if (room.game !== g) return;
      botTurn(g); afterAction(room, true);
    }, BOT_DELAY);
    return;
  }
  if (room.turnSeconds > 0) {
    if (g.turnOwner !== g.turn || g.turnRound !== g.round) {
      g.turnOwner = g.turn; g.turnRound = g.round;
      g.turnDeadline = Date.now() + room.turnSeconds * 1000;
    }
    room.timer = setTimeout(() => {
      if (room.game !== g) return;
      g.log.push({ n: ++g.seq, text: `⏰ Tiden tog slut för ${cur.name} – turen avslutas automatiskt.` });
      autoFinishTurn(g); afterAction(room, true);
    }, Math.max(0, g.turnDeadline - Date.now()));
  } else g.turnDeadline = null;
}

function afterAction(room, turnMayHaveChanged) {
  if (turnMayHaveChanged) scheduleTurn(room);
  broadcast(room);
}

// --- anslutningar ---
io.on('connection', socket => {
  let room = null, member = null;

  function attach(r, m) {
    room = r; member = m; m.sockets.add(socket.id);
    socket.join(r.code);
  }

  socket.on('create', ({ name } = {}, cb = () => {}) => {
    const code = newCode();
    const r = { code, members: [], hostId: null, turnSeconds: 120, game: null, lastActive: Date.now() };
    const m = { id: crypto.randomUUID(), token: crypto.randomUUID(), name: cleanName(name), color: PLAYER_COLORS[0], bot: false, sockets: new Set() };
    r.members.push(m); r.hostId = m.id; rooms.set(code, r);
    attach(r, m); cb({ ok: true, code, token: m.token }); broadcast(r);
  });

  socket.on('join', ({ code, name, token } = {}, cb = () => {}) => {
    const r = rooms.get(String(code || '').toUpperCase());
    if (!r) return cb({ ok: false, error: 'Rummet finns inte (koden kan vara fel, eller så har servern startat om).' });
    let m = token && r.members.find(x => x.token === token);
    if (!m) {
      if (r.game) return cb({ ok: false, error: 'Spelet har redan börjat i det här rummet.' });
      if (r.members.length >= 6) return cb({ ok: false, error: 'Rummet är fullt (max 6).' });
      const used = new Set(r.members.map(x => x.color));
      m = { id: crypto.randomUUID(), token: crypto.randomUUID(), name: cleanName(name), color: PLAYER_COLORS.find(c => !used.has(c)), bot: false, sockets: new Set() };
      r.members.push(m);
    }
    attach(r, m); cb({ ok: true, code: r.code, token: m.token }); broadcast(r);
  });

  const isHost = () => room && member && room.hostId === member.id;

  socket.on('settings', ({ turnSeconds } = {}) => {
    if (!isHost() || room.game) return;
    if (TIMER_OPTIONS.includes(turnSeconds)) room.turnSeconds = turnSeconds;
    broadcast(room);
  });

  socket.on('setColor', ({ color } = {}) => {
    if (!room || room.game || !PLAYER_COLORS.includes(color)) return;
    if (room.members.some(m => m !== member && m.color === color)) return;
    member.color = color; broadcast(room);
  });

  socket.on('addBot', () => {
    if (!isHost() || room.game || room.members.length >= 6) return;
    const used = new Set(room.members.map(x => x.color));
    const usedNames = new Set(room.members.map(x => x.name));
    room.members.push({ id: crypto.randomUUID(), token: null, name: BOT_NAMES.find(n => !usedNames.has(n)) || 'Bot', color: PLAYER_COLORS.find(c => !used.has(c)), bot: true, sockets: new Set() });
    broadcast(room);
  });

  socket.on('kick', ({ id } = {}) => {
    if (!isHost() || room.game || id === member.id) return;
    const k = room.members.find(m => m.id === id);
    if (!k) return;
    room.members = room.members.filter(m => m !== k);
    for (const sid of k.sockets) io.to(sid).emit('kicked');
    broadcast(room);
  });

  socket.on('start', (_ = {}, cb = () => {}) => {
    if (!isHost() || room.game) return cb({ ok: false });
    if (room.members.length < 2) return cb({ ok: false, error: 'Det behövs minst 2 spelare (lägg till en datorspelare om ni är för få).' });
    room.game = createGame(room.members.map(m => ({ id: m.id, name: m.name, color: m.color, bot: m.bot })));
    cb({ ok: true }); afterAction(room, true);
  });

  socket.on('action', (a = {}, cb = () => {}) => {
    if (!room?.game) return cb({ ok: false, error: 'Inget spel pågår.' });
    const g = room.game;
    const pi = g.players.findIndex(p => p.id === member.id);
    const before = `${g.turn}:${g.round}`;
    const res = act(g, pi, a);
    cb(res);
    if (res.ok) afterAction(room, before !== `${g.turn}:${g.round}` || g.phase === 'over');
  });

  // den som har turen visar vad den har markerat på kartan
  socket.on('select', ({ from, to } = {}) => {
    if (!room?.game || !member) return;
    const g = room.game;
    const pi = g.players.findIndex(p => p.id === member.id);
    if (setFocus(g, pi, typeof from === 'string' ? from : null, typeof to === 'string' ? to : null)) broadcast(room);
  });

  socket.on('chat', ({ text } = {}) => {
    if (!room || !member) return;
    const t = String(text || '').trim().slice(0, 200);
    if (t) io.to(room.code).emit('chat', { name: member.name, color: member.color, text: t });
  });

  socket.on('backToLobby', () => {
    if (!isHost() || !room.game || room.game.phase !== 'over') return;
    clearTimeout(room.timer); clearTimeout(room.botTimer);
    room.game = null; broadcast(room);
  });

  socket.on('leave', (_ = {}, cb = () => {}) => {
    if (!room || !member) return cb({ ok: true });
    const r = room, m = member;
    for (const sid of m.sockets) { io.sockets.sockets.get(sid)?.leave(r.code); }
    m.sockets.clear();
    if (r.game && r.game.phase !== 'over') {
      // mitt i ett parti: en datorspelare tar över platsen
      const p = r.game.players.find(x => x.id === m.id);
      if (p && p.alive !== false) { p.bot = true; r.game.log.push({ n: ++r.game.seq, text: `${m.name} lämnade – en datorspelare tar över.` }); }
      m.bot = true;
    } else r.members = r.members.filter(x => x !== m);
    if (r.hostId === m.id) r.hostId = r.members.find(x => !x.bot)?.id ?? null;
    room = null; member = null;
    cb({ ok: true });
    if (!r.members.some(x => !x.bot)) { clearTimeout(r.timer); clearTimeout(r.botTimer); rooms.delete(r.code); return; }
    afterAction(r, true);
  });

  socket.on('disconnect', () => {
    if (!room || !member) return;
    member.sockets.delete(socket.id);
    if (!room.game && member.sockets.size === 0) {
      // i lobbyn: släpp platsen efter en stund om personen inte kommer tillbaka
      setTimeout(() => {
        if (room.game || member.sockets.size > 0 || !room.members.includes(member)) return;
        room.members = room.members.filter(m => m !== member);
        if (room.hostId === member.id) room.hostId = room.members.find(m => !m.bot)?.id ?? null;
        if (!room.members.some(m => !m.bot)) rooms.delete(room.code); else broadcast(room);
      }, 30_000);
    }
    broadcast(room);
  });
});

// Städa bort rum som ingen använt på 6 timmar.
setInterval(() => {
  for (const [code, r] of rooms) if (Date.now() - r.lastActive > 6 * 3600_000) { clearTimeout(r.timer); clearTimeout(r.botTimer); rooms.delete(code); }
}, 10 * 60_000).unref();

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Stockholmskriget körs! Öppna http://localhost:${PORT} i webbläsaren.`));
export { server };
