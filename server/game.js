// Spelmotor för Stockholmskriget. Ren logik utan nätverk, så att den kan testas för sig.
import { MAP, TERRITORY, CONTINENT, NEIGHBORS } from '../shared/map.js';

export const PLAYER_COLORS = ['#d7263d', '#1b6fd8', '#f0a202', '#2e9e44', '#8e44ad', '#00a6a6'];
const START_ARMIES = { 2: 40, 3: 35, 4: 30, 5: 25, 6: 20 };
const TRADE_VALUES = [4, 6, 8, 10, 12, 15];
const SYMBOLS = ['bro', 'farja', 'tag']; // kortsymboler: Bro, Färja, Tåg

const ids = MAP.territories.map(t => t.id);

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const name = id => TERRITORY[id].name;

export function createGame(players, rng = Math.random) {
  // players: [{id, name, color, bot}]
  const n = players.length;
  if (n < 2 || n > 6) throw new Error('2–6 spelare krävs');
  const order = shuffle([...players], rng);
  const s = {
    players: order.map(p => ({ ...p, alive: true, cards: [] })),
    owner: {}, armies: {},
    turn: 0, round: 1,
    phase: 'reinforce', // reinforce | attack | occupy | fortify | over
    reinforcements: 0,
    conquered: false,
    occupy: null, // {from,to,min,max}
    returnToAttack: false,
    deck: [], tradeCount: 0,
    lastBattle: null,
    winner: null,
    log: [],
    seq: 0,
  };
  // kortlek: ett kort per område + 2 jokrar
  s.deck = shuffle([
    ...ids.map((id, i) => ({ t: id, sym: SYMBOLS[i % 3] })),
    { t: null, sym: 'joker' }, { t: null, sym: 'joker' },
  ], rng);
  // dela ut områden
  shuffle([...ids], rng).forEach((id, i) => { s.owner[id] = i % n; s.armies[id] = 1; });
  // placera resterande starttrupper slumpvis
  for (let p = 0; p < n; p++) {
    const mine = ids.filter(id => s.owner[id] === p);
    let left = START_ARMIES[n] - mine.length;
    while (left-- > 0) s.armies[mine[Math.floor(rng() * mine.length)]]++;
  }
  addLog(s, `Spelet startar! Ordning: ${s.players.map(p => p.name).join(', ')}.`);
  beginTurn(s);
  return s;
}

function addLog(s, text) {
  s.log.push({ n: ++s.seq, text });
  if (s.log.length > 80) s.log.shift();
}

export function territoriesOf(s, p) { return ids.filter(id => s.owner[id] === p); }

export function reinforcementBreakdown(s, p) {
  const owned = territoriesOf(s, p);
  const base = Math.max(3, Math.floor(owned.length / 3));
  const conts = MAP.continents.filter(c => c.territories.every(t => s.owner[t] === p));
  return { base, continents: conts.map(c => ({ name: c.name, bonus: c.bonus })), total: base + conts.reduce((a, c) => a + c.bonus, 0) };
}

function beginTurn(s) {
  const p = s.turn;
  const r = reinforcementBreakdown(s, p);
  s.reinforcements = r.total;
  s.phase = 'reinforce';
  s.conquered = false;
  s.occupy = null;
  s.returnToAttack = false;
  s.lastBattle = null;
  s.focus = null;
  s.turnStartedAt = Date.now();
  const extra = r.continents.length ? ` (varav kontinentbonus: ${r.continents.map(c => `${c.name} +${c.bonus}`).join(', ')})` : '';
  addLog(s, `${s.players[p].name} tur – får ${r.total} trupper${extra}.`);
}

export function nextTradeValue(s) {
  const i = s.tradeCount;
  return i < TRADE_VALUES.length ? TRADE_VALUES[i] : TRADE_VALUES[TRADE_VALUES.length - 1] + 5 * (i - TRADE_VALUES.length + 1);
}

export function isValidSet(cards) {
  if (cards.length !== 3) return false;
  const syms = cards.map(c => c.sym).filter(x => x !== 'joker');
  const u = new Set(syms);
  return u.size <= 1 || u.size === syms.length; // alla lika eller alla olika (joker passar allt)
}

function findSet(cards) {
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      for (let k = j + 1; k < cards.length; k++)
        if (isValidSet([cards[i], cards[j], cards[k]])) return [i, j, k];
  return null;
}

function reachableOwn(s, from) {
  const p = s.owner[from];
  const seen = new Set([from]); const q = [from];
  while (q.length) for (const nb of NEIGHBORS[q.pop()]) if (!seen.has(nb) && s.owner[nb] === p) { seen.add(nb); q.push(nb); }
  seen.delete(from);
  return seen;
}

function rollDice(n, rng) { return Array.from({ length: n }, () => 1 + Math.floor(rng() * 6)).sort((a, b) => b - a); }

function err(msg) { return { ok: false, error: msg }; }

// Huvudfunktion: spelaren `pi` (index) gör `a`. Returnerar {ok} eller {ok:false,error}.
export function act(s, pi, a, rng = Math.random) {
  if (s.phase === 'over') return err('Spelet är slut.');
  if (pi !== s.turn) return err('Det är inte din tur.');
  const me = s.players[pi];
  switch (a.type) {
    case 'trade': {
      const forced = me.cards.length >= 5;
      if (!(s.phase === 'reinforce' || (s.phase === 'attack' && forced))) return err('Du kan bara byta kort i början av turen.');
      const idx = [...new Set(a.cards || [])].filter(i => Number.isInteger(i) && i >= 0 && i < me.cards.length);
      if (idx.length !== 3) return err('Välj tre kort.');
      const chosen = idx.map(i => me.cards[i]);
      if (!isValidSet(chosen)) return err('Korten måste vara tre lika eller tre olika (joker passar alla).');
      const value = nextTradeValue(s);
      s.tradeCount++;
      me.cards = me.cards.filter((_, i) => !idx.includes(i));
      s.deck.push(...chosen); // korten går tillbaka i leken
      let bonusText = '';
      const ownedCard = chosen.find(c => c.t && s.owner[c.t] === pi);
      if (ownedCard) { s.armies[ownedCard.t] += 2; bonusText = ` (+2 på ${name(ownedCard.t)})`; }
      if (s.phase === 'attack') { s.phase = 'reinforce'; s.returnToAttack = true; s.reinforcements = 0; }
      s.reinforcements += value;
      addLog(s, `${me.name} bytte in kort för ${value} trupper${bonusText}.`);
      return { ok: true };
    }
    case 'place': {
      if (s.phase !== 'reinforce') return err('Du kan inte placera trupper nu.');
      if (me.cards.length >= 5) return err('Du har 5 kort och måste byta in tre först.');
      const t = a.t; const n = Math.min(Math.max(1, a.n | 0), s.reinforcements);
      if (s.owner[t] !== pi) return err('Du kan bara placera på dina egna områden.');
      s.armies[t] += n; s.reinforcements -= n;
      if (s.reinforcements === 0) {
        s.phase = 'attack';
        if (s.returnToAttack) s.returnToAttack = false;
      }
      return { ok: true, placed: n };
    }
    case 'attack': {
      if (s.phase !== 'attack') return err('Du kan inte anfalla nu.');
      const { from, to } = a;
      if (s.owner[from] !== pi) return err('Anfall från ditt eget område.');
      if (!NEIGHBORS[from]?.includes(to)) return err('Områdena gränsar inte till varandra.');
      if (s.owner[to] === pi) return err('Du kan inte anfalla dig själv.');
      if (s.armies[from] < 2) return err('Du behöver minst 2 trupper för att anfalla.');
      s.focus = { from, to, phase: 'attack' };
      const result = { id: ++s.seq, from, to, rounds: 0, attackerLost: 0, defenderLost: 0, dice: null, conquered: false, blitz: !!a.blitz };
      const defender = s.owner[to];
      do {
        const ad = Math.min(3, s.armies[from] - 1, a.blitz ? 3 : Math.max(1, a.dice | 0 || 3));
        const dd = Math.min(2, s.armies[to]);
        const ar = rollDice(ad, rng), dr = rollDice(dd, rng);
        for (let i = 0; i < Math.min(ad, dd); i++) {
          if (ar[i] > dr[i]) { s.armies[to]--; result.defenderLost++; } else { s.armies[from]--; result.attackerLost++; }
        }
        result.rounds++; result.dice = { a: ar, d: dr }; result.lastAttackDice = ad;
      } while (a.blitz && s.armies[to] > 0 && s.armies[from] > 1);
      const dName = s.players[defender].name;
      if (s.armies[to] === 0) {
        result.conquered = true;
        s.focus = null;
        s.owner[to] = pi; s.conquered = true;
        const min = Math.min(result.lastAttackDice, s.armies[from] - 1), max = s.armies[from] - 1;
        s.armies[to] = 0;
        addLog(s, `${me.name} erövrade ${name(to)} från ${dName}! (förlorade ${result.attackerLost}, ${dName} förlorade ${result.defenderLost})`);
        // eliminerad?
        if (territoriesOf(s, defender).length === 0) {
          const dp = s.players[defender];
          dp.alive = false;
          me.cards.push(...dp.cards); dp.cards = [];
          addLog(s, `${dp.name} är utslagen! ${me.name} tar över ${dp.name}s kort.`);
        }
        const alive = s.players.filter(p => p.alive);
        if (alive.length === 1) {
          s.armies[to] = max; s.armies[from] -= max;
          s.phase = 'over'; s.winner = pi;
          addLog(s, `🏆 ${me.name} har tagit hela Stockholm och vinner!`);
        } else if (min >= max) {
          s.armies[to] = max; s.armies[from] -= max; // inget val att göra
        } else {
          s.phase = 'occupy'; s.occupy = { from, to, min, max };
        }
      } else if (a.blitz) {
          addLog(s, `${me.name} anföll ${name(to)} (${dName}) från ${name(from)}: förlorade ${result.attackerLost}, försvararen förlorade ${result.defenderLost}.`);
      }
      s.lastBattle = result;
      return { ok: true, result };
    }
    case 'occupy': {
      if (s.phase !== 'occupy') return err('Inget att flytta in.');
      const { from, to, min, max } = s.occupy;
      const n = Math.min(max, Math.max(min, a.n | 0));
      s.armies[to] = n; s.armies[from] -= n;
      s.occupy = null; s.phase = 'attack';
      return { ok: true };
    }
    case 'endAttack': {
      if (s.phase !== 'attack') return err('Du är inte i anfallsfasen.');
      if (me.cards.length >= 6) return err('Du har för många kort – byt in först.');
      s.phase = 'fortify';
      s.focus = null;
      return { ok: true };
    }
    case 'fortify': {
      if (s.phase !== 'fortify') return err('Du kan inte förflytta nu.');
      const { from, to } = a;
      if (s.owner[from] !== pi || s.owner[to] !== pi) return err('Båda områdena måste vara dina.');
      if (!reachableOwn(s, from).has(to)) return err('Det finns ingen väg genom dina egna områden.');
      const n = Math.min(s.armies[from] - 1, Math.max(1, a.n | 0));
      if (n < 1) return err('Minst en trupp måste stanna kvar.');
      s.armies[from] -= n; s.armies[to] += n;
      addLog(s, `${me.name} flyttade ${n} trupper från ${name(from)} till ${name(to)}.`);
      endTurn(s);
      return { ok: true };
    }
    case 'endTurn': {
      if (s.phase !== 'fortify' && s.phase !== 'attack') return err('Du kan inte avsluta turen nu.');
      if (me.cards.length >= 6) return err('Du har för många kort – byt in först.');
      endTurn(s);
      return { ok: true };
    }
    default: return err('Okänt drag.');
  }
}

function endTurn(s) {
  const me = s.players[s.turn];
  if (s.conquered && s.deck.length) {
    me.cards.push(s.deck.shift());
    addLog(s, `${me.name} drar ett kort.`);
  }
  let next = s.turn;
  do { next = (next + 1) % s.players.length; } while (!s.players[next].alive);
  if (next <= s.turn) s.round++;
  s.turn = next;
  beginTurn(s);
}

// Den som har turen visar för alla vilket område den valt (och vilket mål), så att de andra hänger med.
// Returnerar true om något ändrades.
export function setFocus(s, pi, from, to) {
  if (s.phase === 'over' || pi !== s.turn || !['attack', 'fortify'].includes(s.phase)) return false;
  let f = null;
  if (from && s.owner[from] === pi) {
    f = { from, to: null, phase: s.phase };
    const ok = s.phase === 'attack'
      ? NEIGHBORS[from].includes(to) && s.owner[to] !== pi
      : to !== from && s.owner[to] === pi && reachableOwn(s, from).has(to);
    if (to && ok) f.to = to;
  }
  if (JSON.stringify(f) === JSON.stringify(s.focus ?? null)) return false;
  s.focus = f;
  return true;
}

// Används när turtimern går ut eller av datorspelare: gör färdigt turen automatiskt.
export function autoFinishTurn(s, rng = Math.random) {
  const pi = s.turn; const me = s.players[pi];
  let guard = 0;
  while (s.phase !== 'over' && s.turn === pi && guard++ < 500) {
    if (s.phase === 'occupy') act(s, pi, { type: 'occupy', n: s.occupy.max }, rng);
    else if (s.phase === 'reinforce') {
      if (me.cards.length >= 5 || (s.returnToAttack && me.cards.length >= 3)) {
        const set = findSet(me.cards); if (set) { act(s, pi, { type: 'trade', cards: set }, rng); continue; }
      }
      const border = territoriesOf(s, pi).filter(t => NEIGHBORS[t].some(n => s.owner[n] !== pi));
      const pool = border.length ? border : territoriesOf(s, pi);
      act(s, pi, { type: 'place', t: pool[Math.floor(rng() * pool.length)], n: 1 }, rng);
    } else if (s.phase === 'attack') {
      if (me.cards.length >= 6) { const set = findSet(me.cards); if (set) { act(s, pi, { type: 'trade', cards: set }, rng); continue; } }
      endTurn(s);
    } else if (s.phase === 'fortify') endTurn(s);
  }
}

// Enkel datorspelare: gör en hel tur.
export function botTurn(s, rng = Math.random) {
  const pi = s.turn; const me = s.players[pi];
  // byt kort om möjligt
  let set;
  while (s.phase === 'reinforce' && (set = findSet(me.cards))) act(s, pi, { type: 'trade', cards: set }, rng);
  // förstärk: lägg allt på det gränsområde som har bäst chans att anfalla
  const own = () => territoriesOf(s, pi);
  const score = t => NEIGHBORS[t].filter(n => s.owner[n] !== pi).reduce((m, n) => Math.max(m, -s.armies[n]), -999);
  while (s.phase === 'reinforce') {
    const border = own().filter(t => NEIGHBORS[t].some(n => s.owner[n] !== pi));
    border.sort((a, b) => score(b) - score(a) || s.armies[b] - s.armies[a]);
    act(s, pi, { type: 'place', t: border[0] ?? own()[0], n: s.reinforcements }, rng);
  }
  // anfall så länge det finns bra lägen
  for (let i = 0; i < 40 && s.phase === 'attack'; i++) {
    let best = null;
    for (const t of own()) for (const n of NEIGHBORS[t]) {
      if (s.owner[n] === pi) continue;
      const adv = s.armies[t] - s.armies[n];
      if (s.armies[t] >= 3 && adv >= 2 && (!best || adv > best.adv)) best = { from: t, to: n, adv };
    }
    if (!best) break;
    act(s, pi, { type: 'attack', from: best.from, to: best.to, blitz: true }, rng);
    if (s.phase === 'occupy') act(s, pi, { type: 'occupy', n: s.occupy.max }, rng);
    if (s.phase === 'reinforce') { // tvingat kortbyte efter utslagning
      while ((set = findSet(me.cards)) && me.cards.length >= 3) act(s, pi, { type: 'trade', cards: set }, rng);
      while (s.phase === 'reinforce') act(s, pi, { type: 'place', t: own()[0], n: s.reinforcements }, rng);
    }
  }
  if (s.phase === 'attack') act(s, pi, { type: 'endAttack' }, rng);
  // förflytta: flytta trupper från inlandet till fronten
  if (s.phase === 'fortify') {
    const inland = own().filter(t => s.armies[t] > 1 && NEIGHBORS[t].every(n => s.owner[n] === pi)).sort((a, b) => s.armies[b] - s.armies[a])[0];
    if (inland) {
      const dest = [...reachableOwn(s, inland)].filter(t => NEIGHBORS[t].some(n => s.owner[n] !== pi)).sort((a, b) => s.armies[a] - s.armies[b])[0];
      if (dest) { act(s, pi, { type: 'fortify', from: inland, to: dest, n: s.armies[inland] - 1 }, rng); return; }
    }
    act(s, pi, { type: 'endTurn' }, rng);
  }
  if (s.turn === pi && s.phase !== 'over') autoFinishTurn(s, rng);
}

// Vad en viss spelare får se (andras kort döljs).
export function viewFor(s, pi) {
  return {
    players: s.players.map((p, i) => ({
      name: p.name, color: p.color, alive: p.alive, bot: !!p.bot, cardCount: p.cards.length,
      territories: territoriesOf(s, i).length,
      armies: territoriesOf(s, i).reduce((a, t) => a + s.armies[t], 0),
      income: p.alive ? reinforcementBreakdown(s, i).total : 0,
    })),
    owner: s.owner, armies: s.armies, turn: s.turn, round: s.round, phase: s.phase,
    reinforcements: s.reinforcements, occupy: s.occupy, lastBattle: s.lastBattle, focus: s.focus ?? null,
    winner: s.winner, log: s.log, nextTrade: nextTradeValue(s),
    myIndex: pi, myCards: pi >= 0 ? s.players[pi].cards : [],
    turnDeadline: s.turnDeadline ?? null,
  };
}
