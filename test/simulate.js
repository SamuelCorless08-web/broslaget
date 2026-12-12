// Spelar många partier med bara datorspelare och kontrollerar att reglerna håller.
import { createGame, botTurn, act, autoFinishTurn } from '../server/game.js';
import { MAP } from '../shared/map.js';

let seed = 1; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let finished = 0, totalTurns = 0;
for (let g = 0; g < 200; g++) {
  const n = 2 + (g % 5);
  const s = createGame(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Bot' + i, bot: true })), rng);
  let turns = 0;
  while (s.phase !== 'over' && turns < 3000) {
    botTurn(s, rng); turns++;
    for (const t of MAP.territories) {
      if (!(s.armies[t.id] >= 1)) throw new Error(`Område ${t.id} har ${s.armies[t.id]} trupper (parti ${g})`);
      if (!s.players[s.owner[t.id]].alive) throw new Error('Död spelare äger område');
    }
    const cards = s.players.reduce((a, p) => a + p.cards.length, 0) + s.deck.length;
    if (cards !== MAP.territories.length + 2) throw new Error('Kort försvann: ' + cards);
  }
  if (s.phase === 'over') { finished++; totalTurns += turns; }
}
// felaktiga drag ska nekas
const s = createGame([{ name: 'A' }, { name: 'B' }], rng);
const other = 1 - s.turn;
if (act(s, other, { type: 'endTurn' }).ok) throw new Error('Fel spelare fick agera');
if (act(s, s.turn, { type: 'attack', from: 'A1', to: 'G6' }).ok) throw new Error('Anfall i fel fas');
// turtimern: automatisk avslutning ska alltid gå vidare till nästa spelare
const t = createGame([{ name: 'A' }, { name: 'B' }, { name: 'C' }], rng);
for (let i = 0; i < 30; i++) {
  const before = t.turn;
  if (i % 2) botTurn(t, rng); else autoFinishTurn(t, rng);
  if (t.phase !== 'over' && t.turn === before) throw new Error('Turen gick inte vidare efter timeout');
}
console.log(`OK: ${finished}/200 partier fick en vinnare, snitt ${Math.round(totalTurns / Math.max(1, finished))} turer.`);
if (finished < 190) throw new Error('För många partier tog aldrig slut');
