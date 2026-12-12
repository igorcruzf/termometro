// Termômetro em vários celulares: regras pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert');
const Salas = require('../vendor/salas.js');
const { definition, viewFor } = require('../online.js');

const GAME = definition(500);

function table(names) {
  const events = [];
  let ts = 0;
  let seq = 0;
  const push = (type, by, data) => {
    const ev = { id: `ev${String(++seq).padStart(4, '0')}`, ts: ++ts, by, type, data };
    events.push(ev);
    const d = Salas.derive(GAME, events);
    if (d.rejected.has(ev.id)) {
      events.pop();
      throw new Error(d.rejected.get(ev.id));
    }
    return d;
  };
  const ids = names.map((n) => n.toLowerCase());
  push('$create', ids[0], {});
  ids.forEach((id, i) => push('$join', id, { name: names[i] }));
  const t = {
    ids,
    act: (by, type, data = {}) => push(type, by, type.startsWith('$') ? data : { step: t.st.step, ...data }),
    get d() { return Salas.derive(GAME, events); },
    get st() { return t.d.state; },
    view: (pid) => viewFor(t.st, pid, t.d.roster, () => true),
    /** Rodada inteira: tema, abrir, ordem (certa ou invertida). */
    round(right = true) {
      const cap = t.st.deal.captain;
      t.act(cap, 'theme', { i: 3 });
      t.act(cap, 'open');
      const nums = t.st.deal.numbers;
      const order = Object.keys(nums).sort((a, b) => (right ? nums[a] - nums[b] : nums[b] - nums[a]));
      t.act(cap, 'reveal', { order });
      t.act(cap, 'next');
    },
  };
  return t;
}

test('partida em vários celulares: cada um vê só o seu número; capitão ordena', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  assert.throws(() => t.act('bia', 'start'), /organiza/);
  t.act('ana', 'start');
  const cap = t.st.deal.captain;
  const other = t.ids.find((id) => id !== cap);
  assert.equal(t.view(cap).myNumber, null, 'capitão não tem número');
  assert.ok(t.view(other).myNumber >= 1);
  assert.equal(t.view(other).numbers, null, 'ninguém vê o número dos outros antes da revelação');
  assert.throws(() => t.act(other, 'theme', { i: 1 }), /capitão/);
  assert.throws(() => t.act(cap, 'open'), /tema/);
  t.act(cap, 'theme', { i: 10 });
  t.act(cap, 'open');
  assert.equal(t.st.phase, 'answers');
  assert.throws(() => t.act(cap, 'reveal', { order: [other] }), /Ordene/);
  const nums = t.st.deal.numbers;
  t.act(cap, 'reveal', { order: Object.keys(nums).sort((a, b) => nums[b] - nums[a]) });
  assert.equal(t.st.temp, 2, '3 pessoas invertidas: 2 fora');
  assert.deepEqual(t.view(other).numbers, nums, 'na revelação todo mundo vê');
  t.act(cap, 'next');
  t.round();
  t.round();
  t.round();
  assert.equal(t.st.phase, 'end');
  assert.equal(t.st.temp, 0);
  assert.equal(t.st.rounds.length, 4);
});

test('toque atrasado é recusado; capitão que sai pula a rodada; quem sai some da ordem', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Edu']);
  t.act('ana', 'start');
  const step = t.st.step;
  const cap = t.st.deal.captain;
  t.act(cap, 'theme', { i: 1 });
  t.act(cap, 'open');
  assert.throws(() => t.act(cap, 'theme', { i: 2, step }), /já passou/);
  const leaver = Object.keys(t.st.deal.numbers)[0];
  t.act(leaver, '$leave', { player: leaver });
  assert.equal(Object.keys(t.st.deal.numbers).length, 3);
  const nextCap = t.st.captains[t.st.round + 1];
  t.act(cap, '$leave', { player: cap });
  assert.equal(t.st.phase, 'theme');
  assert.equal(t.st.deal.captain === nextCap || t.st.deal.captain !== cap, true);
  assert.ok(!(cap in t.st.deal.numbers) && !(leaver in t.st.deal.numbers));
});

test('quem organiza pode pular a rodada de um capitão sumido e jogar de novo no fim', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'start');
  const r = t.st.round;
  if (t.st.deal.captain !== 'ana') {
    assert.throws(() => t.act('bia' === t.st.deal.captain ? 'caio' : 'bia', 'skip'), /organiza/);
    t.act('ana', 'skip');
    assert.equal(t.st.round, r + 1);
  }
  while (t.st.phase !== 'end') t.round(true);
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'theme');
  assert.equal(t.st.games, 2);
});
