// Termômetro — cada um no seu celular. A sala é compartilhada (vendor/salas.js); cada tela mostra
// só o número de quem está com o celular. O modo de um celular só fica em um-celular.html.
(() => {
  'use strict';

  const T = Termometro;
  const TEMAS = TERMOMETRO_TEMAS;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const params = new URLSearchParams(location.search);
  const deck = new T.ThemeDeck(TEMAS, localStorage);

  const S = {
    room: null,
    state: null,
    joining: null,
    claim: null,
    drafts: { name: localStorage.getItem('termometro:nome') || '', code: (params.get('sala') || '').toUpperCase().slice(0, 4) },
    homeMode: params.get('sala') ? 'join' : 'create',
    homeError: '',
    order: [], // ordem que o capitão está montando
    screenKey: '',
    peopleOpen: false,
  };

  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hue = (n) => 215 - ((n - 1) * 215) / 9;
  let toastTimer;
  const phaseKey = () => (S.state ? S.state.step : null);
  // Confirmação dentro da página: o confirm() nativo é bloqueado em alguns navegadores embutidos
  // (link aberto dentro de outro app) e a pergunta some sem a pessoa conseguir responder.
  // A resposta só vale para o momento da pergunta: se a partida andou enquanto a caixa estava
  // aberta, o "Sim" não faz nada (a ação sairia carimbada com a fase nova).
  // anyPhase: perguntas que não dependem da fase (sair, tirar alguém, coisas só deste celular).
  function ask(message, okLabel = 'Sim', { anyPhase = false } = {}) {
    const at = phaseKey();
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      if (typeof d.showModal !== 'function') return resolve(confirm(message)); // navegador sem <dialog>
      d.className = 'ask-dialog';
      d.innerHTML = '<p class="ask-msg"></p><div class="ask-actions"><button class="btn btn-line" type="button" value="no">Cancelar</button><button class="btn btn-go" type="button" value="yes"></button></div>';
      d.querySelector('.ask-msg').textContent = message;
      d.querySelector('[value=yes]').textContent = okLabel;
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) return d.close(b.value);
        const r = d.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) d.close('no'); // tocou fora da caixa
      });
      d.addEventListener('close', () => {
        d.remove();
        const yes = d.returnValue === 'yes';
        const moved = !anyPhase && phaseKey() !== at;
        if (yes && moved) toast('A partida andou enquanto você decidia. Confira e tente de novo.');
        resolve(yes && !moved);
      });
      document.body.append(d);
      d.showModal();
      d.querySelector('[value=no]').focus(); // Enter sem querer não confirma nada destrutivo
    });
  }

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }
  const basePath = location.pathname.replace(/index\.html$/, '');
  const passaBtn = (id) => (window.Mesa ? Mesa.botaoPassa(id, 'kick-btn') : ''); // "Passar a organização", só para quem organiza
  const trocaBtn = (cls) => (window.Mesa ? Mesa.botao(cls) : ''); // "Trocar de jogo"
  const inviteUrl = (code) => `${location.origin}${basePath}?sala=${code}`;

  function act(type, data) {
    if (!S.room) return false;
    try {
      S.room.act(type, { step: S.state ? S.state.step : 0, ...data });
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    }
  }

  // ---------- sala ----------

  const GAME = TermometroOnline.definition(TEMAS.length);
  const RESUME_MS = 12 * 60 * 60 * 1000;

  function roomOptions() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return {};
    const opts = {};
    if (params.get('brokers')) opts.brokers = params.get('brokers').split(',');
    if (params.get('away')) opts.awayAfterMs = Number(params.get('away')) * 1000;
    return opts;
  }

  function openRoom(code, joining) {
    closeRoom();
    const room = new Salas.Room(GAME, code, roomOptions());
    S.room = room;
    S.joining = joining || null;
    room.subscribe(onRoomChange);
    if (window.Mesa) Mesa.conecta(GAME.id, room, { convite: inviteUrl(room.code) });
    room.start().catch((e) => {
      if (S.room === room) goHome('', e.message);
    });
    const keep = ['brokers', 'away'].filter((k) => params.get(k)).map((k) => `&${k}=${encodeURIComponent(params.get(k))}`).join('');
    history.replaceState(null, '', `${basePath}?sala=${room.code}${keep}`);
    onRoomChange();
    return room;
  }
  function closeRoom() {
    if (window.Mesa) Mesa.desconecta();
    if (S.room) S.room.close();
    Object.assign(S, { room: null, state: null, joining: null, claim: null, peopleOpen: false });
  }
  function goHome(code, error) {
    closeRoom();
    S.homeMode = code ? 'join' : 'create';
    S.drafts.code = code || '';
    S.homeError = error || '';
    history.replaceState(null, '', basePath);
    render();
  }
  function onRoomChange() {
    const room = S.room;
    if (!room || S.creating) return;
    const cur = room.current;
    if (!cur.player && S.joining) {
      if (cur.found === 'found') {
        const { name } = S.joining;
        S.joining = null;
        try {
          room.join(name);
          return;
        } catch (e) {
          if (e.code === 'name_taken' && e.player) S.claim = e.player;
          else return goHome(room.code, e.message);
        }
      } else if (cur.found === 'missing') {
        return goHome(room.code, 'Sala não encontrada. Confira o código.');
      }
    } else if (!cur.player && cur.removed) {
      return goHome('', cur.removed === 'kicked' ? 'A mesa votou para tirar você desta sala.' : 'Você saiu desta sala em outro aparelho.');
    } else if (!cur.player && !S.claim && cur.found === 'found') {
      return goHome(room.code, room.playerId ? 'Você não está mais nessa sala. Entre de novo.' : '');
    } else if (!cur.player && !S.claim && cur.found === 'missing') {
      return goHome('', 'Essa sala não existe mais. Crie uma nova.');
    }
    S.state = cur.player && cur.state ? { ...TermometroOnline.viewFor(cur.state, cur.me, cur.roster, (id) => room.isOnline(id)), code: room.code } : null;
    render();
  }
  function createRoom(name, code = Salas.newCode()) {
    const room = openRoom(code);
    S.creating = true;
    try {
      room.create(name, {});
    } finally {
      S.creating = false;
    }
    onRoomChange();
  }
  function lastRoom() {
    const r = Salas.recentRooms(GAME.id)[0];
    return r && r.playerId && Date.now() - r.at < RESUME_MS ? r : null;
  }

  // ---------- componentes ----------

  const byId = (st, id) => st.players.find((p) => p.id === id);
  const nameOf = (st, id) => h(byId(st, id) ? byId(st, id).name : 'Alguém');
  const isHost = (st) => st.me === st.hostId;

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
  const themeCard = (theme, mark, small) => `<div class="theme${small ? ' small' : ''}"><p class="theme-t">${h(theme.t)}</p>${scale(theme, mark)}</div>`;

  function header(st) {
    const shown = st.phase === 'reveal' ? st.round : st.round + 1;
    return `
      <header class="top">
        <div><span class="round">Rodada ${Math.min(shown, st.totalRounds)} de ${st.totalRounds}</span><span class="cap">Capitão: <b>${nameOf(st, st.captain)}</b></span></div>
        ${thermo(st.temp, 'mini')}
      </header>`;
  }

  // ---------- telas ----------

  function resumeView() {
    const r = lastRoom();
    if (!r) return '';
    return `<div class="card resume"><p>Você estava na sala <b>${h(r.code)}</b>${r.name ? ` como <b>${h(r.name)}</b>` : ''}.</p><button class="btn btn-go" data-action="resume" data-code="${h(r.code)}">Voltar para a sala</button></div>`;
  }

  function homeView() {
    const d = S.drafts;
    const join = S.homeMode === 'join';
    return `
      <header class="hero">
        ${thermo(6, 'hero-thermo')}
        <div>
          <h1 class="logo">Termô<span>metro</span></h1>
          <p class="tagline">Cada um recebe no celular um número secreto de 1 a 10 e responde o tema na temperatura certa. O capitão tem que pôr todo mundo em ordem só pelas respostas.</p>
        </div>
      </header>
      ${resumeView()}
      <form class="card" data-form="home" novalidate>
        <label class="field"><span>Seu nome</span><input class="input" data-draft="name" maxlength="16" autocomplete="nickname" placeholder="Como te chamam?" value="${h(d.name)}"></label>
        ${join ? `<label class="field"><span>Código da sala</span><input class="input input-code" data-draft="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${h(d.code)}"></label>` : ''}
        ${S.homeError ? `<p class="err" role="alert">${h(S.homeError)}</p>` : ''}
        <button class="btn btn-go" type="submit">${join ? 'Entrar na sala' : 'Criar sala'}</button>
        <button class="btn btn-line" type="button" data-action="mode" data-mode="${join ? 'create' : 'join'}">${join ? 'Criar uma sala nova' : 'Entrar com código'}</button>
      </form>
      <a class="alt-mode" href="um-celular.html">Só tem um celular? <b>Jogar passando o celular</b></a>
      <details class="howto">
        <summary>Como se joga</summary>
        <ol>
          <li>Todo mundo entra na mesma sala, cada um no seu celular. De ${T.MIN_PLAYERS} a ${T.MAX_PLAYERS} pessoas.</li>
          <li>Cada rodada uma pessoa é o <b>capitão</b>: escolhe e mostra o tema. Ex.: “Lugares para um primeiro encontro”, de <i>1 = desastre</i> a <i>10 = casamento garantido</i>.</li>
          <li>Os outros recebem no celular um número secreto, todos diferentes, e falam em voz alta uma resposta que combine com ele. Não vale dizer o número!</li>
          <li>O capitão toca nas pessoas do menor para o maior e revela. Todo mundo vê os números.</li>
          <li>Cada pessoa fora do lugar esquenta o termômetro 1 grau (no máximo 3 por rodada). Acertar todo mundo esfria 1 grau. Em ${T.LIMIT}°, estoura. Cada um é capitão uma vez.</li>
        </ol>
      </details>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function claimView() {
    const p = S.claim;
    return `
      <section class="stage">
        <h2>Já tem ${h(p.name)} nessa sala</h2>
        <p class="hint">É você em outro celular (ou abriu o site de novo)? Dá para continuar de onde parou.</p>
        <button class="btn btn-go" data-action="claim">Sou eu, continuar como ${h(p.name)}</button>
        <button class="btn btn-line" data-action="claimCancel">Não sou eu, usar outro nome</button>
      </section>`;
  }

  function lobbyView(st) {
    const present = st.players.filter((p) => !p.away).length;
    const missing = Math.max(0, T.MIN_PLAYERS - present);
    const host = byId(st, st.hostId);
    return `
      <section class="stage">
        <h2>${st.phase === 'end' ? 'De novo?' : 'Chame a turma'}</h2>
        <p class="hint">Quem for jogar entra pelo link ou digita o código. Fechou o app? Abra de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${st.code.split('').join(' ')}">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <ol class="names">${st.players.map((p) => `<li><span>${h(p.name)}${p.id === st.hostId ? ' <small>organiza</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</span></li>`).join('')}</ol>
        ${isHost(st)
          ? `<button class="btn btn-go" data-action="start" ${missing || present > T.MAX_PLAYERS ? 'disabled' : ''}>${missing ? `Falta${missing > 1 ? 'm' : ''} ${missing}` : present > T.MAX_PLAYERS ? `No máximo ${T.MAX_PLAYERS}` : 'Começar'}</button>`
          : `<p class="hint center">Esperando ${h(host ? host.name : 'quem organiza')} começar…</p>`}
      </section>`;
  }

  function themeView(st) {
    const mine = st.captain === st.me;
    if (!mine) {
      return `${header(st)}<section class="stage"><h2>${nameOf(st, st.captain)} está escolhendo o tema</h2><p class="hint">Já já aparece o seu número.</p>${st.myNumber ? '' : '<p class="hint">Você está assistindo esta partida.</p>'}${skipButton(st)}</section>`;
    }
    const theme = st.theme != null ? TEMAS[st.theme] : null;
    return `
      ${header(st)}
      <section class="stage">
        <p class="kicker">Você é o capitão</p>
        <h2>Escolha o tema</h2>
        ${theme ? themeCard(theme) : '<p class="hint">Sorteando…</p>'}
        <div class="row">
          <button class="btn btn-line" data-action="swap">Trocar tema</button>
          <button class="btn btn-go" data-action="open" ${theme ? '' : 'disabled'}>Mostrar para todos</button>
        </div>
      </section>`;
  }

  function skipButton(st) {
    const c = byId(st, st.captain);
    return isHost(st) && st.captain !== st.me && c && (!c.online || c.away) ? `<button class="link" data-action="skip">${nameOf(st, st.captain)} sumiu? Pular a rodada</button>` : '';
  }

  function answersView(st) {
    const theme = TEMAS[st.theme];
    if (st.captain !== st.me) {
      if (st.myNumber == null) return `${header(st)}<section class="stage">${themeCard(theme, null)}<p class="hint">Você está assistindo esta rodada.</p></section>`;
      return `
        ${header(st)}
        <section class="stage number">
          <p class="kicker">Seu número</p>
          <div class="num" style="--h:${hue(st.myNumber)}">${st.myNumber}</div>
          ${themeCard(theme, st.myNumber)}
          <p class="hint">Fale em voz alta uma resposta nessa temperatura. Não conte o número! ${nameOf(st, st.captain)} vai pôr todo mundo em ordem.</p>
          ${skipButton(st)}
        </section>`;
    }
    const others = st.others;
    S.order = S.order.filter((id) => others.includes(id));
    const left = others.filter((id) => !S.order.includes(id));
    return `
      ${header(st)}
      <section class="stage">
        <p class="kicker">Você é o capitão</p>
        ${themeCard(theme, null, true)}
        <p class="hint">Ouça as respostas. Pode pedir para repetir e discutir. Depois toque nas pessoas do <b>1</b> (${h(theme.lo)}) para o <b>10</b> (${h(theme.hi)}).</p>
        <ol class="order">${S.order.map((id, i) => `<li><button class="pill on" data-action="unpick" data-p="${h(id)}"><i>${i + 1}º</i> ${nameOf(st, id)} <span aria-hidden="true">✕</span></button></li>`).join('')}</ol>
        <div class="pool">${left.map((id) => `<button class="pill" data-action="pick" data-p="${h(id)}">${nameOf(st, id)}</button>`).join('')}</div>
        <button class="btn btn-go" data-action="reveal" ${left.length ? 'disabled' : ''}>${left.length ? `Falta ordenar ${left.length}` : 'Revelar os números'}</button>
      </section>`;
  }

  function revealView(st) {
    const res = st.result;
    const wrong = new Set(res.wrong);
    const title = res.perfect ? 'Na mosca! 🎯' : `${res.wrong.length} fora do lugar`;
    const sub = res.perfect ? 'Todo mundo no lugar: o termômetro esfria 1 grau.' : `O termômetro esquenta ${res.heat} grau${res.heat > 1 ? 's' : ''}${res.heat < res.wrong.length ? ' (no máximo 3 por rodada)' : ''}.`;
    const canNext = st.captain === st.me || isHost(st);
    return `
      ${header(st)}
      <section class="stage reveal">
        <h2>${title}</h2>
        <p class="hint">${sub}</p>
        <div class="theme small"><p class="theme-t">${h(TEMAS[st.theme].t)}</p></div>
        <ol class="cards">${st.order.map((id, i) => `<li class="${wrong.has(i) ? 'bad' : 'good'}${id === st.me ? ' me' : ''}" style="--d:${i * 0.35}s;--h:${hue(st.numbers[id])}"><span class="who">${nameOf(st, id)}</span><b>${st.numbers[id]}</b></li>`).join('')}</ol>
        <div class="big-thermo">${thermo(st.temp)}</div>
        ${canNext ? `<button class="btn btn-go" data-action="next">${st.round >= st.totalRounds || st.temp >= T.LIMIT ? 'Ver o resultado' : 'Próxima rodada'}</button>` : '<p class="hint center">Esperando a próxima rodada…</p>'}
      </section>`;
  }

  function endView(st) {
    const r = T.rating({ burst: st.burst, rounds: st.rounds, temp: st.temp, captains: { length: st.totalRounds } });
    return `
      <section class="stage end">
        <div class="big-thermo">${thermo(Math.min(st.temp, T.LIMIT), st.burst ? 'boom' : '')}</div>
        <h2>${r.title}</h2>
        <p class="hint">${r.text}</p>
        <ol class="history">${st.rounds.map((x) => `<li><b>${nameOf(st, x.captain)}</b> · ${h(TEMAS[x.theme].t)} <span class="${x.perfect ? 'ok' : 'ko'}">${x.perfect ? 'na mosca' : `${x.wrong} fora`}</span></li>`).join('')}</ol>
        ${isHost(st) ? '<button class="btn btn-go" data-action="start">Jogar de novo</button>' : '<p class="hint center">Quem organiza começa outra partida.</p>'}
        ${trocaBtn('btn btn-line')}
      </section>`;
  }

  function gameView(st) {
    const offline = S.room && S.room.status !== 'online';
    const views = { lobby: lobbyView, theme: themeView, answers: answersView, reveal: revealView, end: endView };
    return `
      <header class="topbar">
        <button class="roomchip" data-action="share">Sala <b>${h(st.code)}</b></button>
        ${offline ? '<span class="conn">Reconectando…</span>' : ''}
        <span class="top-actions"><button class="leave" data-action="people">Pessoas</button><button class="leave" data-action="leave">Sair</button></span>
      </header>
      ${S.room && S.room.current.outdated ? '<div class="banner"><span>Este celular está com outra versão do jogo.</span> <button class="link" data-action="reload">Recarregar</button></div>' : ''}
      ${kickBanners(st)}
      ${(views[st.phase] || lobbyView)(st)}
      ${S.peopleOpen ? peopleSheet(st) : ''}`;
  }

  function kickBanners(st) {
    if (!S.room) return '';
    return st.players
      .filter((p) => p.id !== st.me)
      .map((p) => ({ p, k: S.room.kickStatus(p.id) }))
      .filter(({ k }) => k.votes > 0 && !k.mine)
      .map(({ p, k }) => `<div class="banner"><span>Votação para tirar <b>${h(p.name)}</b> da sala: ${k.votes} de ${k.needed}.</span> <button class="link" data-action="kick" data-id="${h(p.id)}" data-vote="true">Votar também</button></div>`)
      .join('');
  }
  function peopleSheet(st) {
    const others = st.players.filter((p) => p.id !== st.me);
    const fresh = S.peopleFresh;
    S.peopleFresh = false;
    return `
      <div class="sheet-bg" data-action="peopleClose"></div>
      <section class="sheet${fresh ? ' fresh' : ''}" role="dialog" aria-label="Pessoas na sala">
        <h3>Pessoas na sala</h3>
        <p class="sheet-lead">Alguém foi embora ou o celular sumiu? A mesa vota: a pessoa sai com os votos de metade da mesa (pelo menos 2).</p>
        <ul class="kick-list">
          ${others.length ? others.map((p) => {
            const k = S.room.kickStatus(p.id);
            const status = [p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ');
            return `<li><span class="kick-name">${h(p.name)}${status ? `<small>${status}</small>` : ''}${k.votes ? `<small>${k.votes} de ${k.needed} votos para sair</small>` : ''}</span><button class="kick-btn${k.mine ? ' on' : ''}" data-action="kick" data-id="${h(p.id)}" data-vote="${!k.mine}">${k.mine ? 'Desfazer voto' : 'Votar para tirar'}</button>${passaBtn(p.id)}</li>`;
          }).join('') : '<li class="kick-empty">Só você por aqui.</li>'}
        </ul>
        <button class="btn btn-line" data-action="peopleClose">Fechar</button>
      </section>`;
  }

  function render() {
    const st = S.state;
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.draft : null;
    let key;
    let html;
    if (!S.room) {
      key = 'home';
      html = homeView();
    } else if (S.claim) {
      key = 'claim';
      html = claimView();
    } else if (!st) {
      key = 'loading';
      html = `<div class="loading"><p>${S.room.found === 'searching' ? 'Procurando a sala' : 'Entrando na sala'}…</p><button class="btn btn-line" data-action="cancelSearch">Cancelar</button></div>`;
    } else {
      key = `${st.phase}:${st.step}`;
      if (key !== S.screenKey && st.phase === 'answers') S.order = [];
      // capitão: sorteia o primeiro tema assim que a rodada começa
      if (st.phase === 'theme' && st.captain === st.me && st.theme == null && S.drawnFor !== st.step) {
        S.drawnFor = st.step;
        setTimeout(() => act('theme', { i: deck.draw().i }), 0);
      }
      html = gameView(st);
    }
    const changed = key !== S.screenKey;
    S.screenKey = key;
    $app.innerHTML = html;
    document.body.dataset.screen = st ? st.phase : 'home';
    if (changed) {
      const stage = $app.querySelector('.stage, .hero');
      if (stage) stage.classList.add('enter');
      window.scrollTo({ top: 0 });
    }
    $app.querySelectorAll('[data-draft]').forEach((el) => {
      if (S.drafts[el.dataset.draft] != null) el.value = S.drafts[el.dataset.draft];
    });
    if (focusKey) {
      const el = $app.querySelector(`[data-draft="${focusKey}"]`);
      if (el) el.focus({ preventScroll: true });
    }
    if (st) {
      const need = (st.phase === 'theme' && st.captain === st.me) || (st.phase === 'answers' && st.captain === st.me);
      document.title = need ? '• Sua vez — Termômetro' : `Sala ${st.code} — Termômetro`;
      if (changed && st.phase === 'answers' && navigator.vibrate) navigator.vibrate(35);
    } else {
      document.title = 'Termômetro';
    }
  }

  // ---------- eventos ----------

  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.draft;
    if (!k) return;
    if (k === 'code') {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
    }
    S.drafts[k] = e.target.value;
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (S.drafts.name || '').trim();
    if (!name) {
      S.homeError = 'Escreva seu nome para entrar.';
      return render();
    }
    localStorage.setItem('termometro:nome', name);
    try {
      if (S.homeMode === 'join') {
        const code = Salas.normalizeCode(S.drafts.code || '');
        if (code.length !== 4) throw new Error('O código tem 4 letras.');
        openRoom(code, { name });
      } else {
        createRoom(name);
      }
      S.homeError = '';
    } catch (err) {
      closeRoom();
      S.homeError = err.message;
    }
    render();
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const st = S.state;
    switch (a) {
      case 'mode':
        S.homeMode = el.dataset.mode;
        S.homeError = '';
        render();
        break;
      case 'share': {
        if (window.Mesa && Mesa.convite()) return;
        const url = inviteUrl(st.code);
        if (navigator.share) {
          try { await navigator.share({ title: 'Termômetro', text: `Bora jogar? Sala ${st.code}`, url }); return; } catch { /* cancelado */ }
        }
        try {
          await navigator.clipboard.writeText(url);
          toast('Link do convite copiado.');
        } catch {
          toast(url);
        }
        break;
      }
      case 'leave': {
        if (!(await ask('Sair desta sala?', 'Sim', { anyPhase: true }))) return;
        const room = S.room;
        S.room = null;
        try { room.leave(); } catch { /* já tinha saído */ }
        room.close();
        goHome();
        break;
      }
      case 'people':
        S.peopleOpen = !S.peopleOpen;
        S.peopleFresh = S.peopleOpen;
        render();
        break;
      case 'peopleClose':
        S.peopleOpen = false;
        render();
        break;
      case 'kick': {
        const p = byId(st, el.dataset.id);
        if (!p) return;
        const yes = el.dataset.vote === 'true';
        if (yes && !(await ask(`Votar para tirar ${p.name} da sala?`))) return;
        try {
          if (S.room.voteKick(p.id, yes)) toast(`${p.name} saiu da sala.`);
        } catch (err) {
          toast(err.message);
        }
        break;
      }
      case 'cancelSearch':
        goHome(S.room ? S.room.code : '');
        break;
      case 'reload':
        location.reload();
        break;
      case 'resume':
        openRoom(el.dataset.code);
        break;
      case 'claim':
        try {
          S.room.claim(S.claim.id);
          S.claim = null;
          onRoomChange();
        } catch (err) {
          goHome(S.room.code, err.message);
        }
        break;
      case 'claimCancel':
        goHome(S.room.code, 'Escolha outro nome para entrar.');
        break;
      case 'swap':
        act('theme', { i: deck.draw().i });
        break;
      case 'pick':
        if (!S.order.includes(el.dataset.p)) S.order.push(el.dataset.p);
        render();
        break;
      case 'unpick':
        S.order = S.order.filter((x) => x !== el.dataset.p);
        render();
        break;
      case 'reveal':
        act('reveal', { order: S.order });
        break;
      case 'skip':
        if (await ask('Pular a rodada deste capitão?')) act('skip');
        break;
      default:
        act(a);
    }
  });

  let wakeLock = null;
  async function keepAwake() {
    if (!S.state || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch { /* sem permissão */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake);

  const urlCode = Salas.normalizeCode(params.get('sala') || '');
  if (urlCode && Salas.recentRooms(GAME.id).some((r) => r.code === urlCode && r.playerId)) openRoom(urlCode);
  // Senão, a turma pode ter vindo de outro jogo da Igoteca: entra direto na sala nova (mesa.js).
  else if (!window.Mesa || !Mesa.recebe(GAME.id, {
    cria: (nome, code) => createRoom(nome, code),
    entra: (nome, code) => openRoom(code, { name: nome }),
    erro: goHome,
  })) render();
})();
