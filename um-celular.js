// Termômetro — interface de um celular só. O estado fica salvo no aparelho: recarregar não perde a partida.
(() => {
  'use strict';

  const T = Termometro;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const KEY = 'termometro:partida';
  const deck = new T.ThemeDeck(TERMOMETRO_TEMAS, localStorage);

  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  })();

  // screen: home | captain | pass | number | talk | order | reveal | end
  const S = saved && saved.game && !saved.game.over ? saved : {
    names: JSON.parse(localStorage.getItem('termometro:nomes') || '[]'),
    draft: '',
    game: null,
    deal: null,
    screen: 'home',
    passIdx: 0,
    order: [],
    peek: null,
    swaps: 0,
    result: null,
    error: '',
  };

  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hue = (n) => 215 - ((n - 1) * 215) / 9; // 1 azul gelado … 10 vermelho quente
  const nameOf = (i) => h(S.game.players[i]);

  function save() {
    const { draft, error, lastKey, focusAdd, ...rest } = S;
    try {
      localStorage.setItem(KEY, JSON.stringify(rest));
      localStorage.setItem('termometro:nomes', JSON.stringify(S.names));
    } catch {
      /* sem espaço */
    }
  }

  let toastTimer;
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }

  // ---------- componentes ----------

  function thermo(temp, extra = '') {
    const pct = Math.min(100, (temp / T.LIMIT) * 100);
    return `
      <div class="thermo ${extra}" role="img" aria-label="Termômetro em ${temp} de ${T.LIMIT} graus">
        <div class="tube"><i style="height:${pct}%"></i>${Array.from({ length: T.LIMIT - 1 }, (_, k) => `<s style="bottom:${((k + 1) * 100) / T.LIMIT}%"></s>`).join('')}</div>
        <div class="bulb"></div>
        <b>${temp}°</b>
      </div>`;
  }

  function scale(theme, mark) {
    return `
      <div class="scale">
        <div class="bar">${mark ? `<span class="mark" style="left:${((mark - 1) * 100) / 9}%;--h:${hue(mark)}">${mark}</span>` : ''}</div>
        <div class="ends"><span><b>1</b> ${h(theme.lo)}</span><span>${h(theme.hi)} <b>10</b></span></div>
      </div>`;
  }

  function themeCard(theme, mark) {
    return `<div class="theme"><p class="theme-t">${h(theme.t)}</p>${scale(theme, mark)}</div>`;
  }

  function header() {
    const g = S.game;
    return `
      <header class="top">
        <div><span class="round">Rodada ${S.screen === 'reveal' ? g.rounds.length : g.round + 1} de ${g.captains.length}</span><span class="cap">Capitão: <b>${nameOf(S.deal ? S.deal.captain : g.captains[g.round])}</b></span></div>
        ${thermo(g.temp, 'mini')}
      </header>`;
  }

  // ---------- telas ----------

  function homeView() {
    const n = S.names;
    const ok = n.length >= T.MIN_PLAYERS && n.length <= T.MAX_PLAYERS;
    return `
      <header class="hero">
        ${thermo(6, 'hero-thermo')}
        <div>
          <h1 class="logo">Termô<span>metro</span></h1>
          <p class="tagline">Cada um recebe um número secreto de 1 a 10 e responde o tema na temperatura certa. O capitão tem que pôr todo mundo em ordem só pelas respostas.</p>
        </div>
      </header>
      <section class="card">
        <h2>Quem vai jogar?</h2>
        <p class="hint">Na ordem em que estão sentados. Um celular só, que passa de mão em mão. De ${T.MIN_PLAYERS} a ${T.MAX_PLAYERS} pessoas.</p>
        <form class="add" data-form="add">
          <input class="input" data-draft maxlength="16" placeholder="Nome" autocomplete="off" enterkeyhint="done" value="${h(S.draft)}">
          <button class="btn btn-line" type="submit">Pôr</button>
        </form>
        <ol class="names">${n.map((x, i) => `<li><span>${h(x)}</span><button class="x" data-action="up" data-i="${i}" aria-label="Subir ${h(x)}" ${i ? '' : 'disabled'}>↑</button><button class="x" data-action="remove" data-i="${i}" aria-label="Tirar ${h(x)}">✕</button></li>`).join('')}</ol>
        ${S.error ? `<p class="err">${h(S.error)}</p>` : ''}
        <button class="btn btn-go" data-action="start" ${ok ? '' : 'disabled'}>${n.length < T.MIN_PLAYERS ? `Falta${T.MIN_PLAYERS - n.length > 1 ? 'm' : ''} ${T.MIN_PLAYERS - n.length}` : 'Começar'}</button>
      </section>
      <details class="howto">
        <summary>Como se joga</summary>
        <ol>
          <li>Cada rodada uma pessoa é o <b>capitão</b>: lê o tema em voz alta. Ex.: “Lugares para um primeiro encontro”, de <i>1 = desastre</i> a <i>10 = casamento garantido</i>.</li>
          <li>O celular passa por todo mundo (menos o capitão). Cada um vê seu número secreto, todos diferentes, e esconde.</li>
          <li>Cada um fala, em voz alta, uma resposta que combine com seu número. Quem tem 2 fala algo bem ruim; quem tem 9, algo quase perfeito. Não vale dizer o número!</li>
          <li>O capitão toca nas pessoas na ordem, do menor para o maior. Depois todo mundo vê os números.</li>
          <li>Cada pessoa fora do lugar esquenta o termômetro 1 grau (no máximo 3 por rodada). Acertar todo mundo esfria 1 grau. Se chegar a ${T.LIMIT}°, estoura e acaba. Cada um é capitão uma vez: aguentem até o fim!</li>
        </ol>
      </details>
      <a class="alt-mode" href="./">Cada um tem celular? <b>Jogar em sala</b></a>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function captainView() {
    const d = S.deal;
    return `
      ${header()}
      <section class="stage">
        <p class="kicker">Celular com ${nameOf(d.captain)}</p>
        <h2>Leia o tema em voz alta</h2>
        ${themeCard(d.theme)}
        <div class="row">
          <button class="btn btn-line" data-action="swap">Trocar tema</button>
          <button class="btn btn-go" data-action="pass">Distribuir números</button>
        </div>
        <p class="hint">Em seguida o celular passa por ${d.others.map(nameOf).join(', ')}.</p>
      </section>`;
  }

  function passView() {
    const p = S.deal.others[S.passIdx];
    return `
      ${header()}
      <section class="stage pass">
        <p class="kicker">${S.passIdx + 1} de ${S.deal.others.length}</p>
        <h2>Passe o celular para<br><span class="who">${nameOf(p)}</span></h2>
        <p class="hint">Só ${nameOf(p)} olha a próxima tela.</p>
        <button class="btn btn-go big" data-action="show">Sou ${nameOf(p)}: ver meu número</button>
      </section>`;
  }

  function numberView() {
    const p = S.peek ?? S.deal.others[S.passIdx];
    const n = S.deal.numbers[p];
    return `
      <section class="stage number">
        <p class="kicker">${nameOf(p)}, seu número é</p>
        <div class="num" style="--h:${hue(n)}">${n}</div>
        ${themeCard(S.deal.theme, n)}
        <p class="hint">Pense numa resposta nessa temperatura. Não conte o número!</p>
        <button class="btn btn-go big" data-action="hide">Esconder${S.peek == null && S.passIdx + 1 < S.deal.others.length ? ' e passar' : ''}</button>
      </section>`;
  }

  function talkView() {
    const d = S.deal;
    const left = d.others.filter((p) => !S.order.includes(p));
    return `
      ${header()}
      <section class="stage">
        <p class="kicker">Celular com ${nameOf(d.captain)}</p>
        <h2>Respostas na mesa</h2>
        <div class="theme small"><p class="theme-t">${h(d.theme.t)}</p>${scale(d.theme)}</div>
        <p class="hint">Cada um fala sua resposta. Pode pedir para repetir, pode discutir. Depois, capitão: toque nas pessoas do <b>1</b> (${h(d.theme.lo)}) para o <b>10</b> (${h(d.theme.hi)}).</p>
        <ol class="order">${S.order.map((p, i) => `<li><button class="pill on" data-action="unpick" data-p="${p}"><i>${i + 1}º</i> ${nameOf(p)} <span aria-hidden="true">✕</span></button></li>`).join('')}</ol>
        <div class="pool">${left.map((p) => `<button class="pill" data-action="pick" data-p="${p}">${nameOf(p)}</button>`).join('')}</div>
        <button class="btn btn-go" data-action="reveal" ${left.length ? 'disabled' : ''}>${left.length ? `Falta ordenar ${left.length}` : 'Revelar os números'}</button>
        <button class="link" data-action="forgot">Alguém esqueceu o número?</button>
      </section>`;
  }

  function forgotView() {
    return `
      ${header()}
      <section class="stage">
        <h2>Quem esqueceu?</h2>
        <p class="hint">Capitão, não olhe. Entregue o celular para a pessoa.</p>
        <div class="pool">${S.deal.others.map((p) => `<button class="pill" data-action="peek" data-p="${p}">${nameOf(p)}</button>`).join('')}</div>
        <button class="btn btn-line" data-action="back">Voltar</button>
      </section>`;
  }

  function revealView() {
    const last = S.game.rounds[S.game.rounds.length - 1];
    const wrong = new Set(last.wrong);
    const res = last.perfect
      ? { t: 'Na mosca! 🎯', s: 'Todo mundo no lugar: o termômetro esfria 1 grau.' }
      : { t: `${last.wrong.length} fora do lugar`, s: `O termômetro esquenta ${last.heat} grau${last.heat > 1 ? 's' : ''}${last.heat < last.wrong.length ? ' (no máximo 3 por rodada)' : ''}.` };
    return `
      ${header()}
      <section class="stage reveal">
        <h2>${res.t}</h2>
        <p class="hint">${res.s}</p>
        <ol class="cards">${last.order.map((p, i) => `<li class="${wrong.has(i) ? 'bad' : 'good'}" style="--d:${i * 0.35}s;--h:${hue(last.numbers[p])}"><span class="who">${nameOf(p)}</span><b>${last.numbers[p]}</b></li>`).join('')}</ol>
        <div class="big-thermo">${thermo(S.game.temp)}</div>
        <button class="btn btn-go" data-action="next">${S.game.over ? 'Ver o resultado' : `Próxima rodada: capitão ${nameOf(S.game.captains[S.game.round])}`}</button>
      </section>`;
  }

  function endView() {
    const g = S.game;
    const r = T.rating(g);
    return `
      <section class="stage end ${g.burst ? 'burst' : ''}">
        <div class="big-thermo">${thermo(Math.min(g.temp, T.LIMIT), g.burst ? 'boom' : '')}</div>
        <h2>${r.title}</h2>
        <p class="hint">${r.text}</p>
        <ol class="history">${g.rounds.map((x) => `<li><b>${h(g.players[x.captain])}</b> · ${h(x.theme.t)} <span class="${x.perfect ? 'ok' : 'ko'}">${x.perfect ? 'na mosca' : `${x.wrong.length} fora`}</span></li>`).join('')}</ol>
        <button class="btn btn-go" data-action="again">Jogar de novo</button>
        <button class="btn btn-line" data-action="home">Mudar as pessoas</button>
      </section>`;
  }

  function render() {
    const views = { home: homeView, captain: captainView, pass: passView, number: numberView, talk: talkView, forgot: forgotView, reveal: revealView, end: endView };
    const key = `${S.screen}:${S.passIdx}:${S.game ? S.game.round : ''}`;
    $app.innerHTML = (views[S.screen] || homeView)();
    document.body.dataset.screen = S.screen;
    if (key !== S.lastKey) {
      const st = $app.querySelector('.stage, .hero');
      if (st) st.classList.add('enter');
      window.scrollTo({ top: 0 });
    }
    S.lastKey = key;
    if (S.screen === 'home' && S.focusAdd) {
      S.focusAdd = false;
      $app.querySelector('[data-draft]').focus();
    }
    save();
  }

  // ---------- ações ----------

  function newRound() {
    S.deal = T.dealRound(S.game, deck.draw());
    S.screen = 'captain';
    S.passIdx = 0;
    S.order = [];
    S.peek = null;
  }

  function start() {
    try {
      S.game = T.newGame(S.names);
      S.error = '';
      newRound();
    } catch (e) {
      S.error = e.message;
    }
  }

  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-draft]')) S.draft = e.target.value;
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = S.draft.trim();
    if (!name) return;
    if (S.names.some((n) => n.toLowerCase() === name.toLowerCase())) return toast('Esse nome já está na lista.');
    if (S.names.length >= T.MAX_PLAYERS) return toast(`No máximo ${T.MAX_PLAYERS} pessoas.`);
    S.names.push(name);
    S.draft = '';
    S.error = '';
    S.focusAdd = true;
    render();
  });

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const p = Number(el.dataset.p);
    switch (a) {
      case 'remove':
        S.names.splice(Number(el.dataset.i), 1);
        break;
      case 'up': {
        const i = Number(el.dataset.i);
        [S.names[i - 1], S.names[i]] = [S.names[i], S.names[i - 1]];
        break;
      }
      case 'start':
        start();
        break;
      case 'swap':
        S.deal.theme = deck.draw();
        S.swaps += 1;
        break;
      case 'pass':
        S.screen = 'pass';
        S.passIdx = 0;
        break;
      case 'show':
        S.screen = 'number';
        break;
      case 'hide':
        if (S.peek != null) {
          S.peek = null;
          S.screen = 'talk';
        } else if (S.passIdx + 1 < S.deal.others.length) {
          S.passIdx += 1;
          S.screen = 'pass';
        } else {
          S.screen = 'talk';
          toast(`Devolva o celular para ${S.game.players[S.deal.captain]}.`);
        }
        break;
      case 'pick':
        if (!S.order.includes(p)) S.order.push(p);
        break;
      case 'unpick':
        S.order = S.order.filter((x) => x !== p);
        break;
      case 'forgot':
        S.screen = 'forgot';
        break;
      case 'peek':
        S.peek = p;
        S.screen = 'number';
        break;
      case 'back':
        S.screen = 'talk';
        break;
      case 'reveal':
        try {
          T.finishRound(S.game, S.deal, S.order);
          S.screen = 'reveal';
          if (navigator.vibrate) navigator.vibrate(30);
        } catch (err) {
          toast(err.message);
        }
        break;
      case 'next':
        if (S.game.over) S.screen = 'end';
        else newRound();
        break;
      case 'again':
        start();
        break;
      case 'home':
        S.game = null;
        S.deal = null;
        S.screen = 'home';
        break;
      default:
        return;
    }
    render();
  });

  render();
})();
