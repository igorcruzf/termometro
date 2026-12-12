// Termômetro com cada um no seu celular: regras para a biblioteca de salas (vendor/salas.js).
//
// A partida é um log de eventos que todo celular tem; cada um aplica as mesmas regras e chega ao
// mesmo estado. O número de cada pessoa é sorteado com ctx.shuffle (igual em todos) e a tela só
// mostra o seu. Toda ação leva `step` (a fase em que foi feita): toque atrasado é recusado.
(function (root) {
  'use strict';

  const T = typeof module !== 'undefined' && module.exports ? require('./game.js') : root.Termometro;

  class GameError extends Error {}
  const fail = (msg) => {
    throw new GameError(msg);
  };

  function definition(themeCount) {
    function deal(st, ctx) {
      const cap = st.captains[st.round];
      const others = st.players.filter((id) => id !== cap && !ctx.roster.get(id)?.left);
      const nums = ctx.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).slice(0, others.length);
      st.deal = { captain: cap, theme: null, numbers: {} };
      others.forEach((id, i) => {
        st.deal.numbers[id] = nums[i];
      });
      st.order = [];
      st.result = null;
      next(st, 'theme');
    }
    function next(st, phase) {
      st.phase = phase;
      st.step += 1;
    }
    /** Próxima rodada (ou fim), pulando capitães que saíram da sala. */
    function advance(st, ctx) {
      while (st.round < st.captains.length && ctx.roster.get(st.captains[st.round])?.left) st.round += 1;
      if (st.round >= st.captains.length || st.temp >= T.LIMIT) {
        st.over = true;
        st.burst = st.temp >= T.LIMIT;
        return next(st, 'end');
      }
      if (st.players.filter((id) => !ctx.roster.get(id)?.left).length < 3) {
        st.over = true;
        return next(st, 'end');
      }
      deal(st, ctx);
    }

    return {
      id: 'termometro',
      version: 1,
      maxPlayers: T.MAX_PLAYERS,

      setup() {
        return { phase: 'lobby', step: 0, players: [], captains: [], round: 0, temp: 0, deal: null, order: [], result: null, rounds: [], over: false, burst: false, games: 0 };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        const hostId = () => ctx.roster.host()?.id;
        switch (ev.type) {
          case '$join':
          case '$rename':
          case '$back':
          case '$away':
            return;
          case '$leave': {
            const id = d.player;
            if (!st.deal || st.phase === 'end' || st.phase === 'lobby') return;
            if (id === st.deal.captain) {
              // capitão foi embora: a rodada não vale, segue para a próxima
              st.round += 1;
              return advance(st, ctx);
            }
            if (st.deal.numbers[id] != null) {
              delete st.deal.numbers[id];
              st.order = st.order.filter((x) => x !== id);
            }
            return;
          }
        }
        if (d.step !== st.step) fail('Essa fase já passou.');
        const cap = st.deal && st.deal.captain;
        switch (ev.type) {
          case 'start': {
            if (pid !== hostId()) fail('Só quem organiza a sala pode começar.');
            if (st.phase !== 'lobby' && st.phase !== 'end') fail('A partida já começou.');
            const people = ctx.roster.present().map((p) => p.id);
            if (people.length < T.MIN_PLAYERS) fail(`Precisa de pelo menos ${T.MIN_PLAYERS} pessoas.`);
            if (people.length > T.MAX_PLAYERS) fail(`No máximo ${T.MAX_PLAYERS} pessoas.`);
            const first = ctx.randomInt(people.length);
            Object.assign(st, {
              players: people,
              captains: people.map((_, i) => people[(first + i) % people.length]),
              round: 0,
              temp: 0,
              rounds: [],
              over: false,
              burst: false,
            });
            st.games += 1;
            return deal(st, ctx);
          }
          case 'theme': {
            if (st.phase !== 'theme') fail('Agora não.');
            if (pid !== cap) fail('Quem escolhe o tema é o capitão.');
            if (!Number.isInteger(d.i) || d.i < 0 || d.i >= themeCount) fail('Tema inválido.');
            st.deal.theme = d.i;
            return;
          }
          case 'open': {
            if (st.phase !== 'theme' || st.deal.theme == null) fail('Escolha o tema primeiro.');
            if (pid !== cap) fail('Quem mostra o tema é o capitão.');
            return next(st, 'answers');
          }
          case 'reveal': {
            if (st.phase !== 'answers') fail('Agora não.');
            if (pid !== cap) fail('Quem ordena é o capitão.');
            const others = Object.keys(st.deal.numbers);
            const order = Array.isArray(d.order) ? d.order : [];
            if (order.length !== others.length || new Set(order).size !== order.length || !order.every((x) => others.includes(x))) {
              fail('Ordene todo mundo antes de revelar.');
            }
            const res = T.judge(order.map((x) => st.deal.numbers[x]));
            st.temp = Math.max(0, st.temp + res.heat);
            st.order = order;
            st.result = res;
            st.rounds.push({ captain: cap, theme: st.deal.theme, perfect: res.perfect, wrong: res.wrong.length });
            st.round += 1;
            return next(st, 'reveal');
          }
          case 'next': {
            if (st.phase !== 'reveal') fail('Agora não.');
            if (pid !== cap && pid !== hostId()) fail('Quem passa a rodada é o capitão.');
            return advance(st, ctx);
          }
          case 'skip': {
            // capitão sumiu: quem organiza pula a rodada
            if (pid !== hostId()) fail('Só quem organiza pode pular a rodada.');
            if (st.phase !== 'theme' && st.phase !== 'answers') fail('Agora não.');
            st.round += 1;
            return advance(st, ctx);
          }
          default:
            fail('Ação desconhecida.');
        }
      },
    };
  }

  /** O que cada celular vê: só o próprio número (todos depois da revelação). */
  function viewFor(st, pid, roster, isOnline) {
    const host = roster.host();
    const reveal = st.phase === 'reveal';
    return {
      me: pid,
      hostId: host ? host.id : null,
      phase: st.phase,
      step: st.step,
      players: roster.active().map((p) => ({ id: p.id, name: p.name, away: p.away, online: isOnline(p.id), playing: st.players.includes(p.id) })),
      round: st.round,
      totalRounds: st.captains.length,
      temp: st.temp,
      captain: st.deal ? st.deal.captain : null,
      theme: st.deal ? st.deal.theme : null,
      myNumber: st.deal && st.deal.numbers[pid] != null ? st.deal.numbers[pid] : null,
      others: st.deal ? Object.keys(st.deal.numbers) : [],
      numbers: reveal ? { ...st.deal.numbers } : null,
      order: st.order,
      result: st.result,
      rounds: st.rounds,
      over: st.over,
      burst: st.burst,
    };
  }

  const api = { definition, viewFor, GameError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TermometroOnline = api;
})(typeof window !== 'undefined' ? window : globalThis);
