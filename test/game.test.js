const test = require('node:test');
const assert = require('node:assert');
const T = require('../game.js');
const { TEMAS } = require('../temas.js');

test('temas: 500, sem repetir, com os dois extremos', () => {
  assert.equal(TEMAS.length, 500);
  assert.equal(new Set(TEMAS.map((x) => x.t.toLowerCase())).size, 500);
  for (const x of TEMAS) assert.ok(x.t && x.lo && x.hi, JSON.stringify(x));
});

test('números: todos diferentes, de 1 a 10', () => {
  for (let k = 1; k <= 10; k++) {
    const n = T.drawNumbers(k);
    assert.equal(new Set(n).size, k);
    assert.ok(n.every((x) => x >= 1 && x <= 10));
  }
  assert.throws(() => T.drawNumbers(11));
});

test('julgamento: quem está fora do lugar é o mínimo que precisa mudar', () => {
  assert.deepEqual(T.judge([1, 4, 7, 9]), { wrong: [], perfect: true, heat: -1 });
  assert.equal(T.judge([2, 1, 5, 8]).wrong.length, 1);
  assert.equal(T.judge([9, 1, 2, 3]).wrong.length, 1, 'um só no lugar errado, mesmo no começo');
  assert.equal(T.judge([9, 7, 5, 3]).wrong.length, 3);
  assert.equal(T.judge([10, 9, 8, 7, 6]).heat, 3, 'no máximo 3 graus por rodada');
  assert.equal(T.judge([3]).perfect, true);
});

test('partida: cada um é capitão uma vez; termômetro esquenta e esfria', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const g = T.newGame(['Ana', 'Bia', 'Caio', 'Duda'], rand);
  assert.deepEqual([...g.captains].sort(), [0, 1, 2, 3]);
  // rodada perfeita: ordena pelo número
  let d = T.dealRound(g, { t: 'x' }, rand);
  assert.ok(!d.others.includes(d.captain));
  let order = [...d.others].sort((a, b) => d.numbers[a] - d.numbers[b]);
  assert.equal(T.finishRound(g, d, order).perfect, true);
  assert.equal(g.temp, 0, 'não fica abaixo de zero');
  // rodada ao contrário: 2 fora do lugar com 3 pessoas
  d = T.dealRound(g, { t: 'y' }, rand);
  order = [...d.others].sort((a, b) => d.numbers[b] - d.numbers[a]);
  T.finishRound(g, d, order);
  assert.equal(g.temp, 2);
  d = T.dealRound(g, { t: 'z' }, rand);
  assert.throws(() => T.finishRound(g, d, d.others.slice(1)), /Ordene/);
  T.finishRound(g, d, [...d.others].sort((a, b) => d.numbers[a] - d.numbers[b]));
  assert.equal(g.temp, 1);
  d = T.dealRound(g, { t: 'w' }, rand);
  T.finishRound(g, d, [...d.others].sort((a, b) => d.numbers[a] - d.numbers[b]));
  assert.equal(g.over, true);
  assert.equal(g.burst, false);
  assert.match(T.rating(g).title, /perfeita/);
});

test('termômetro estoura em 10 graus', () => {
  const g = T.newGame(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']);
  for (let r = 0; r < 6 && !g.over; r++) {
    const d = T.dealRound(g, { t: 't' });
    T.finishRound(g, d, [...d.others].sort((a, b) => d.numbers[b] - d.numbers[a]));
  }
  assert.equal(g.burst, true);
  assert.equal(g.rounds.length, 4, '3 graus por rodada: estoura na quarta');
});

test('nomes: mínimo, máximo e repetidos', () => {
  assert.throws(() => T.newGame(['a', 'b']), /pelo menos/);
  assert.throws(() => T.newGame('abcdefghijkl'.split('')), /máximo/);
  assert.throws(() => T.newGame(['Ana', 'ana', 'Bia']), /iguais/);
});

test('baralho não repete tema até acabar e lembra entre partidas', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const themes = Array.from({ length: 5 }, (_, i) => ({ t: `t${i}` }));
  const a = new T.ThemeDeck(themes, storage);
  const first = [a.draw().i, a.draw().i, a.draw().i];
  const b = new T.ThemeDeck(themes, storage);
  const rest = [b.draw().i, b.draw().i];
  assert.equal(new Set([...first, ...rest]).size, 5);
  assert.ok(Number.isInteger(b.draw().i), 'recomeça depois de usar todos');
});
