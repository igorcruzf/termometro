// Termômetro — regras. Um celular só, que passa de mão em mão.
//
// Cada rodada uma pessoa é a capitã: lê o tema em voz alta. As outras recebem, em segredo, um
// número de 1 a 10 (todos diferentes) e falam uma resposta para o tema na "temperatura" do seu
// número. A capitã ordena as pessoas do 1 ao 10 só pelas respostas. Cada pessoa fora do lugar
// esquenta o termômetro (até 3 graus por rodada); acertar tudo esfria. Em 10 graus, estoura.
(function (root) {
  'use strict';

  const MIN_PLAYERS = 3;
  const MAX_PLAYERS = 11; // capitã + até 10 números diferentes
  const LIMIT = 10; // graus até estourar
  const MAX_HEAT = 3; // uma rodada ruim esquenta no máximo isso (mesas grandes erram mais)

  /** Embaralha uma cópia (rand: função que devolve [0, 1)). */
  function shuffle(list, rand = Math.random) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** k números diferentes de 1 a 10. */
  function drawNumbers(k, rand = Math.random) {
    if (k < 1 || k > 10) throw new Error('Precisa de 1 a 10 números.');
    return shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], rand).slice(0, k);
  }

  /** Maior sequência crescente (índices), para saber quem ficou no lugar. */
  function longestIncreasing(nums) {
    const n = nums.length;
    const len = Array(n).fill(1);
    const prev = Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) {
        if (nums[j] < nums[i] && len[j] + 1 > len[i]) {
          len[i] = len[j] + 1;
          prev[i] = j;
        }
      }
    }
    let best = -1;
    for (let i = 0; i < n; i++) if (best < 0 || len[i] > len[best]) best = i;
    const keep = new Set();
    for (let i = best; i >= 0; i = prev[i]) keep.add(i);
    return keep;
  }

  /**
   * Resultado da ordem que a capitã montou (números na ordem escolhida, do menor ao maior).
   * `wrong`: posições que estão fora do lugar (o mínimo de pessoas que precisariam mudar).
   */
  function judge(numbersInOrder) {
    const keep = longestIncreasing(numbersInOrder);
    const wrong = numbersInOrder.map((_, i) => i).filter((i) => !keep.has(i));
    const perfect = wrong.length === 0;
    return { wrong, perfect, heat: perfect ? -1 : Math.min(MAX_HEAT, wrong.length) };
  }

  /** Novo jogo: cada pessoa é capitã uma vez, na ordem da roda. */
  function newGame(names, rand = Math.random) {
    const players = names.map((n) => String(n).trim()).filter(Boolean);
    if (players.length < MIN_PLAYERS) throw new Error(`Precisa de pelo menos ${MIN_PLAYERS} pessoas.`);
    if (players.length > MAX_PLAYERS) throw new Error(`No máximo ${MAX_PLAYERS} pessoas (os números vão de 1 a 10).`);
    const keys = players.map((n) => n.toLowerCase());
    if (new Set(keys).size !== keys.length) throw new Error('Tem dois nomes iguais. Diferencie (ex.: Ana B.).');
    const start = Math.floor(rand() * players.length);
    return {
      players,
      captains: players.map((_, i) => (start + i) % players.length),
      round: 0, // índice em captains
      temp: 0,
      rounds: [], // { captain, theme, order: [player], numbers: {player: n}, wrong, perfect, heat }
      over: false,
      burst: false,
    };
  }

  /** Começa a rodada atual: sorteia os números de quem não é capitã. */
  function dealRound(game, theme, rand = Math.random) {
    const cap = game.captains[game.round];
    const others = game.players.map((_, i) => i).filter((i) => i !== cap);
    const nums = drawNumbers(others.length, rand);
    const numbers = {};
    others.forEach((p, i) => {
      numbers[p] = nums[i];
    });
    return { captain: cap, theme, others, numbers };
  }

  /** Fecha a rodada com a ordem da capitã (lista de jogadores, do 1 ao 10). */
  function finishRound(game, deal, order) {
    if (order.length !== deal.others.length || new Set(order).size !== order.length || !order.every((p) => deal.others.includes(p))) {
      throw new Error('Ordene todo mundo antes de revelar.');
    }
    const res = judge(order.map((p) => deal.numbers[p]));
    game.temp = Math.max(0, game.temp + res.heat);
    game.rounds.push({ captain: deal.captain, theme: deal.theme, order, numbers: deal.numbers, ...res });
    game.round += 1;
    if (game.temp >= LIMIT) {
      game.over = true;
      game.burst = true;
    } else if (game.round >= game.captains.length) {
      game.over = true;
    }
    return res;
  }

  /** Nota final da mesa. */
  function rating(game) {
    if (game.burst) return { title: 'O termômetro estourou!', text: `Vocês aguentaram ${game.rounds.length - 1} de ${game.captains.length} rodadas.` };
    const perfect = game.rounds.filter((r) => r.perfect).length;
    if (game.temp === 0) return { title: 'Temperatura perfeita!', text: `Zero grau no fim e ${perfect} rodada${perfect === 1 ? '' : 's'} na mosca. Mesa de telepatas.` };
    if (game.temp <= 3) return { title: 'Clima agradável', text: `Terminaram com ${game.temp}°. Vocês se entendem bem.` };
    if (game.temp <= 6) return { title: 'Esquentou, mas passou', text: `Terminaram com ${game.temp}°. Teve discussão boa.` };
    return { title: 'Por um fio!', text: `Terminaram com ${game.temp}°, quase estourando.` };
  }

  /** Baralho de temas que não repete entre partidas (guarda o que já saiu). */
  class ThemeDeck {
    constructor(themes, storage, rand = Math.random) {
      this.themes = themes;
      this.storage = storage;
      this.rand = rand;
      let used = [];
      try {
        used = JSON.parse((storage && storage.getItem('termometro:usados')) || '[]');
      } catch {
        used = [];
      }
      this.used = new Set(used.filter((i) => Number.isInteger(i) && i >= 0 && i < themes.length));
    }
    draw() {
      if (this.used.size >= this.themes.length) this.used.clear();
      const free = [];
      for (let i = 0; i < this.themes.length; i++) if (!this.used.has(i)) free.push(i);
      const i = free[Math.floor(this.rand() * free.length)];
      this.used.add(i);
      try {
        if (this.storage) this.storage.setItem('termometro:usados', JSON.stringify([...this.used]));
      } catch {
        /* sem espaço: tudo bem */
      }
      return { i, ...this.themes[i] };
    }
  }

  const api = { MIN_PLAYERS, MAX_PLAYERS, LIMIT, MAX_HEAT, shuffle, drawNumbers, longestIncreasing, judge, newGame, dealRound, finishRound, rating, ThemeDeck };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Termometro = api;
})(typeof window !== 'undefined' ? window : globalThis);
