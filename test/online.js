// Startar servern, kopplar upp två "kompisar" + en datorspelare och spelar 30 turer via nätverket.
import { io } from 'socket.io-client';
process.env.PORT = process.env.PORT || '3999';
process.env.BOT_DELAY = '30';
const { server } = await import('../server/index.js');
const URL = `http://localhost:${process.env.PORT}`;
const call = (s, ev, data) => new Promise(r => s.emit(ev, data, r));
const a = io(URL), b = io(URL);
const created = await call(a, 'create', { name: 'Anna' });
if (!created.ok) throw new Error('kunde inte skapa rum');
const joined = await call(b, 'join', { code: created.code, name: 'Bertil' });
if (!joined.ok) throw new Error('kunde inte gå med');
a.emit('addBot');
await new Promise(r => setTimeout(r, 200));
const bad = await call(b, 'start', {});
if (bad.ok) throw new Error('gäst fick starta spelet');

let turns = 0, trades = 0, done;
const finished = new Promise(r => (done = r));
function player(sock) {
  let busy = false, latest = null;
  sock.on('state', st => { latest = st.game; step(); });
  async function step() {
    const g = latest;
    if (g?.phase === 'over') return done();
    if (!g || busy || g.turn !== g.myIndex) return;
    if (turns >= 30) return done();
    busy = true;
    const mine = Object.keys(g.owner).filter(t => g.owner[t] === g.myIndex);
    if (g.phase === 'reinforce' && g.myCards.length >= 5) {
      const { isValidSet } = await import('../server/game.js');
      const c = g.myCards; let set = null;
      for (let i = 0; i < c.length && !set; i++) for (let j = i + 1; j < c.length && !set; j++) for (let k = j + 1; k < c.length && !set; k++) if (isValidSet([c[i], c[j], c[k]])) set = [i, j, k];
      const r = await call(sock, 'action', { type: 'trade', cards: set });
      if (!r.ok) throw new Error('kortbyte nekades: ' + r.error);
      trades++;
    } else if (g.phase === 'reinforce') await call(sock, 'action', { type: 'place', t: mine[0], n: g.reinforcements });
    else if (g.phase === 'occupy') await call(sock, 'action', { type: 'occupy', n: g.occupy.max });
    else if (g.phase === 'attack') {
      const { NEIGHBORS } = await import('../shared/map.js');
      const from = mine.find(t => g.armies[t] > 3 && NEIGHBORS[t].some(n => g.owner[n] !== g.myIndex));
      const r = from ? await call(sock, 'action', { type: 'attack', from, to: NEIGHBORS[from].find(n => g.owner[n] !== g.myIndex), blitz: true }) : null;
      if (!r || (!r.result.conquered)) await call(sock, 'action', { type: 'endAttack' });
    } else if (g.phase === 'fortify') { turns++; await call(sock, 'action', { type: 'endTurn' }); }
    busy = false;
    if (latest !== g) step();
  }
}
player(a); player(b);
const st = await call(a, 'start', {});
if (!st.ok) throw new Error('start misslyckades');
const timeout = setTimeout(() => { console.error('FEL: spelet fastnade'); process.exit(1); }, 60000);
await finished; clearTimeout(timeout);
console.log(`OK: ${turns} mänskliga turer spelades online utan problem (${trades} kortbyten).`);
a.close(); b.close(); server.close(); process.exit(0);
