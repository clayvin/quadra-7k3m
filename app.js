(function () {
  'use strict';

  const V = window.Volei;
  const $ = (id) => document.getElementById(id);
  const STORE = 'volei-times-v2';
  const OLD_STORE = 'volei-times-v1'; // antes dos grupos: um cadastro só
  const FIRST_GROUP = 'Minha pelada';
  const LEVELS = ['Aprendiz', 'Iniciante', 'Intermediário', 'Avançado', 'Competitivo'];
  const SKILL_LABELS = {
    saque: 'Saque', recepcao: 'Recepção', levantamento: 'Levantamento', ataque: 'Ataque', bloqueio: 'Bloqueio', defesa: 'Defesa',
  };
  const ROLE_LABELS = {
    levantador: { one: 'Levantador', short: 'Lev.', many: 'Levantadores' },
    ponteiro: { one: 'Ponteiro', short: 'Pont.', many: 'Ponteiros' },
    central: { one: 'Central', short: 'Cen.', many: 'Centrais' },
    oposto: { one: 'Oposto', short: 'Opo.', many: 'Opostos' },
    libero: { one: 'Líbero', short: 'Líb.', many: 'Líberos' },
  };
  const MIN_PLAYERS = 3; // o menor sorteio possível: duplas com 2 + 1

  const EXAMPLE = `Vôlei de sábado 🏐\n8h às 10h\n\n${[
    'Rafa', 'Bia', 'Duda', 'Caio', 'Léo', 'Mari', 'Gui', 'Paty',
    'Thiago', 'Lari', 'Vini', 'Nanda', 'Bruno', 'Ju', 'Pedro', 'Carol',
  ].map((n, i) => `${i + 1}. ${n}`).join('\n')}\n\nLista de espera\n1. Ana\n2. Beto`;
  const EXAMPLE_LEVELS = [5, 4, 3, 2, 5, 3, 3, 2, 4, 4, 2, 3, 5, 3, 2, 3];

  const blank = () => ({
    text: '', extras: [], removed: [], example: false,
    perTeam: 4, positions: false, advanced: false, teams: [], bench: [],
    ratings: {}, // chave do nome -> { saque, defesa, ataque, levantador, posicao, nome } e as extras do modo avançado; é o cadastro, vale para as próximas peladas
    match: { sides: ['Time 1', 'Time 2'], scores: [0, 0], target: 21 },
    exampleRatings: {}, // separado, para o exemplo não sujar as notas de verdade
  });

  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
  const newGroup = (name, data = {}) => ({ id: newId(), name, data: { ...blank(), ...data } });

  function load() {
    const read = (key) => {
      try { return JSON.parse(localStorage.getItem(key)); } catch { return null; /* ilegível ou bloqueado */ }
    };
    const saved = read(STORE);
    if (saved?.groups?.length) {
      for (const g of saved.groups) g.data = { ...blank(), ...g.data };
      return saved;
    }
    const first = newGroup(FIRST_GROUP, read(OLD_STORE) || {});
    return { active: first.id, groups: [first] };
  }

  // Cada grupo guarda tudo o que é dele; `state` é sempre o do grupo em uso.
  let db = load();
  const activeGroup = () => db.groups.find((g) => g.id === db.active) || db.groups[0];
  let state = activeGroup().data;

  let picked = null; // jogador selecionado na tela de times

  function save() {
    // Um "Desfazer" antigo apagaria a mudança que acabou de ser feita.
    if ($('toast').querySelector('button')) $('toast').hidden = true;
    try { localStorage.setItem(STORE, JSON.stringify(db)); } catch { /* sem armazenamento, segue em memória */ }
  }

  // ---------- Utilidades ----------

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (id) => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const fmt = (n) => n.toFixed(1).replace('.', ',');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const clone = (x) => JSON.parse(JSON.stringify(x));

  /** Troca o conteúdo sem perder o foco de quem usa teclado. */
  function fill(el, html) {
    const key = el.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    el.innerHTML = html;
    if (key) [...el.querySelectorAll('[data-k]')].find((n) => n.dataset.k === key)?.focus();
  }

  let toastTimer;
  function toast(message, undo) {
    const el = $('toast');
    el.textContent = message;
    if (undo) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = 'Desfazer';
      b.onclick = () => { el.hidden = true; undo(); };
      el.append(b);
    }
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 7000 : 3000);
  }

  /** Faz a mudança e oferece desfazer, voltando ao estado anterior. */
  function undoable(message, change) {
    const before = clone(db);
    const hash = location.hash;
    change();
    save();
    toast(message, () => {
      db = before;
      openGroup(db.active);
      if (location.hash !== hash) location.hash = hash;
      else render();
    });
  }

  /** Passa a usar outro grupo. Quem chama redesenha a tela. */
  function openGroup(id) {
    db.active = id;
    state = activeGroup().data;
    picked = null;
    $('text').value = state.text;
    $('search').value = '';
    save();
  }

  // ---------- Jogadores e notas ----------

  const parsed = () => V.parseList(state.text);

  function players() {
    const removed = new Set(state.removed);
    const listed = parsed().players.filter((n) => !removed.has(V.keyOf(n)));
    return V.uniqueNames([...listed, ...state.extras]);
  }

  const ratings = () => (state.example ? state.exampleRatings : state.ratings);
  function ratingOf(name, store = ratings()) {
    const key = V.keyOf(name);
    return Object.hasOwn(store, key) ? store[key] : undefined;
  }
  /** Dupla não tem posição fixa, nem levantador. */
  const hasRoles = () => V.lineupFor(state.perTeam).some(Boolean);
  const usesPositions = () => state.positions && hasRoles();
  /** Levantador vale sempre; as outras posições só com "Jogar com posições". */
  function roleOf(name) {
    if (!hasRoles()) return null;
    const r = ratingOf(name);
    if (r?.levantador) return 'levantador';
    return (usesPositions() && r?.posicao) || null;
  }
  /** Modo avançado: seis notas em vez de três, para o grupo todo. As que não aparecem continuam guardadas. */
  const skills = () => (state.advanced ? V.ADVANCED_SKILLS : V.SKILLS);
  const averageOf = (r) => V.average(r, skills());
  /** Quem muda só as notas não perde a posição. */
  function setRating(name, rating, store = ratings()) {
    const current = ratingOf(name, store);
    store[V.keyOf(name)] = { levantador: false, posicao: null, ...current, ...rating, nome: current?.nome ?? name };
  }
  /** Quem entra numa pelada fica no cadastro, mesmo sem nota. O exemplo fica de fora. */
  function register(names) {
    if (state.example) return;
    for (const n of names) if (!ratingOf(n)) setRating(n, null);
  }
  const registered = () => Object.values(state.ratings).map((r) => r.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const flat = (level) => Object.fromEntries(skills().map((s) => [s, level]));
  const isDetailed = (r) => !!r && new Set(skills().map((s) => r[s] ?? null)).size > 1;

  // ---------- 1. Lista ----------

  function setText(text, { example = false } = {}) {
    Object.assign(state, { text, example, extras: [], removed: [], teams: [], bench: [] });
    $('text').value = text;
    save();
    renderList();
  }

  function renderList() {
    const list = players();
    const { waiting } = parsed();
    $('clear').hidden = !state.text && !list.length;
    $('example').hidden = !!state.text || !!list.length;
    fill($('found'), list.length
      ? `<p class="muted" role="status"><span class="count">${plural(list.length, 'jogador encontrado', 'jogadores encontrados')}</span>${
          waiting ? `<br>${plural(waiting, 'pessoa da espera fica', 'pessoas da espera ficam')} de fora` : ''}</p>
         <ol class="chips">${list.map((n, i) => `<li><span class="n">${i + 1}</span><span>${esc(n)}</span>
           <button class="icon-btn" data-k="rm-${i}" data-remove="${esc(n)}" aria-label="Remover ${esc(n)}">${icon('x')}</button></li>`).join('')}</ol>`
      : `<p class="muted" role="status">${state.text.trim()
          ? 'Nenhum nome encontrado nesse texto. Deixe um nome por linha.'
          : 'Os jogadores aparecem aqui assim que você colar a lista.'}</p>`);
    const missing = MIN_PLAYERS - list.length;
    $('to-levels').disabled = missing > 0;
    $('to-levels').textContent = missing > 0
      ? `${missing === 1 ? 'Falta' : 'Faltam'} ${plural(missing, 'jogador', 'jogadores')}` : 'Continuar';
  }

  $('text').addEventListener('input', () => {
    state.text = $('text').value;
    state.example = false;
    const keys = new Set(parsed().players.map(V.keyOf));
    state.removed = state.removed.filter((k) => keys.has(k));
    state.teams = [];
    state.bench = [];
    save();
    renderList();
  });

  $('paste').onclick = async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { /* sem permissão: cola manualmente */ }
    if (text.trim()) setText(text);
    else {
      $('text').focus();
      toast('Não deu para ler a área de transferência. Cole direto na caixa de texto.');
    }
  };
  $('clear').onclick = () => undoable('Lista limpa', () => setText(''));
  $('example').onclick = () => {
    state.exampleRatings = {};
    setText(EXAMPLE, { example: true });
    players().forEach((n, i) => setRating(n, flat(EXAMPLE_LEVELS[i])));
    // Um jogador com notas diferentes, para mostrar o detalhamento
    setRating('Bia', { saque: 5, defesa: 4, ataque: 3 });
    const roles = {
      levantador: ['Bia', 'Duda', 'Lari', 'Pedro'],
      ponteiro: ['Rafa', 'Léo', 'Gui', 'Thiago', 'Vini', 'Nanda'],
      central: ['Carol', 'Caio'],
      oposto: ['Bruno', 'Mari', 'Ju'],
      libero: ['Paty'],
    };
    for (const [role, names] of Object.entries(roles)) {
      for (const n of names) setRating(n, { ...ratingOf(n), ...(role === 'levantador' ? { levantador: true } : { posicao: role }) });
    }
    save();
  };
  function addToList(name) {
    const key = V.keyOf(name);
    if (state.removed.includes(key)) state.removed = state.removed.filter((k) => k !== key);
    else state.extras.push(V.uniqueNames([...players(), name]).at(-1));
  }
  function removeFromList(name) {
    const key = V.keyOf(name);
    if (state.extras.some((n) => V.keyOf(n) === key)) state.extras = state.extras.filter((n) => V.keyOf(n) !== key);
    else state.removed.push(key);
  }

  $('add-form').onsubmit = (e) => {
    e.preventDefault();
    const names = $('add').value.split(/[,;]/).map(V.cleanName).filter(Boolean);
    if (!names.length) return $('add').focus();
    names.forEach(addToList);
    state.teams = [];
    state.bench = [];
    $('add').value = '';
    save();
    renderList();
  };
  $('found').onclick = (e) => {
    const name = e.target.closest('[data-remove]')?.dataset.remove;
    if (!name) return;
    undoable(`${name} saiu da lista`, () => {
      removeFromList(name);
      state.teams = [];
      state.bench = [];
      renderList();
    });
  };
  // Escolher entre os cadastrados: abre com quem já está na lista marcado.
  let chosen = new Set(); // chaves dos nomes marcados
  const listedKeys = () => new Set(state.example ? [] : players().map(V.keyOf)); // a lista de exemplo é trocada
  const pickable = () => registered().filter((n) => V.keyOf(n).includes(V.keyOf($('picker-search').value)));

  function renderPicker() {
    const all = registered();
    const list = pickable();
    $('picker-info').textContent = all.length
      ? 'Marque quem confirmou. Desmarcar tira da lista.'
      : 'Ninguém cadastrado ainda. Cadastre a turma uma vez e depois é só marcar aqui.';
    $('picker-tools').hidden = $('picker-use').hidden = !all.length;
    $('picker-empty').hidden = !!all.length;
    $('picker-all').textContent = list.length && list.every((n) => chosen.has(V.keyOf(n))) ? 'Desmarcar todos' : 'Marcar todos';
    $('picker-all').disabled = !list.length;
    $('picker-use').textContent = chosen.size ? `Usar ${plural(chosen.size, 'jogador', 'jogadores')}` : 'Usar nenhum';
    $('picker-use').disabled = !chosen.size && !all.some((n) => listedKeys().has(V.keyOf(n)));
    fill($('picker-list'), list.length ? list.map((n) => {
      const key = V.keyOf(n);
      const r = ratingOf(n, state.ratings);
      const avg = averageOf(r);
      const role = ROLE_LABELS[r.levantador ? 'levantador' : r.posicao];
      return `<li><label><input type="checkbox" data-k="${esc(key)}" value="${esc(key)}" ${chosen.has(key) ? 'checked' : ''}>
        <span class="who">${esc(n)}</span>${role ? `<span class="role">${role.one}</span>` : ''}
        <span class="score">${avg === null ? '' : icon('star') + fmt(avg)}</span></label></li>`;
    }).join('') : all.length ? '<li class="muted">Nenhum jogador com esse nome.</li>' : '');
  }

  $('pick').onclick = () => {
    const listed = listedKeys();
    chosen = new Set(registered().map(V.keyOf).filter((k) => listed.has(k)));
    $('picker-search').value = '';
    renderPicker();
    $('picker').showModal();
    $('picker-list').scrollTop = 0;
    ($('picker-list').querySelector('input') || $('picker-empty')).focus({ focusVisible: false });
  };
  $('picker-list').onchange = (e) => {
    if (e.target.checked) chosen.add(e.target.value);
    else chosen.delete(e.target.value);
    renderPicker();
  };
  $('picker-search').oninput = renderPicker;
  $('picker-search').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  $('picker-all').onclick = () => {
    const keys = pickable().map(V.keyOf);
    const all = keys.every((k) => chosen.has(k));
    keys.forEach((k) => (all ? chosen.delete(k) : chosen.add(k)));
    renderPicker();
  };
  $('picker-cancel').onclick = () => $('picker').close();
  $('picker').onclick = (e) => { if (e.target === $('picker')) $('picker').close(); };
  $('picker-form').onsubmit = (e) => {
    e.preventDefault();
    if (state.example) setText('');
    const listed = listedKeys();
    const changed = registered().filter((n) => listed.has(V.keyOf(n)) !== chosen.has(V.keyOf(n)));
    changed.forEach((n) => (chosen.has(V.keyOf(n)) ? addToList(n) : removeFromList(n)));
    if (changed.length) {
      state.teams = [];
      state.bench = [];
    }
    save();
    renderList();
    $('picker').close();
  };

  $('to-levels').onclick = () => {
    register(players());
    save();
    location.hash = '#niveis';
  };

  // ---------- 2. Níveis ----------

  function sizesText(count, perTeam) {
    const sizes = V.teamSizes(count, perTeam);
    const full = sizes.filter((s) => s === perTeam).length;
    const rest = count % perTeam;
    return `${plural(full, 'time', 'times')} de ${perTeam}${rest ? ` e 1 de ${rest}` : ''}`;
  }

  function positionsText() {
    if (!hasRoles()) return 'Não vale para duplas.';
    return state.positions
      ? 'Toque no nome para marcar a posição de cada um.'
      : 'Divide também ponteiros, centrais, opostos e líberos entre os times.';
  }

  /** "Levantadores: 3 de 4" para cada posição em uso. */
  function rolesSummary(list) {
    if (!hasRoles()) return '';
    const needed = V.rolesNeeded(list.length, state.perTeam);
    return V.ROLES.map((role, i) => {
      if (role !== 'levantador' && !usesPositions()) return '';
      const marked = list.filter((n) => roleOf(n) === role).length;
      if (!needed[i] && !marked) return '';
      const enough = marked >= needed[i];
      const count = !needed[i] ? `${marked} (opcional)` : marked > needed[i] ? `${marked} (ideal ${needed[i]})` : `${marked} de ${needed[i]}`;
      return `<li class="${enough ? 'enough' : ''}">${ROLE_LABELS[role].many}: <b>${count}</b></li>`;
    }).join('');
  }

  function renderLevels() {
    const list = players();
    $('positions').checked = usesPositions();
    $('positions').disabled = !hasRoles();
    $('positions-info').textContent = positionsText();
    $('roles').innerHTML = rolesSummary(list);
    $('per-team').value = state.perTeam;
    fill($('levels'), list.map((n, i) => {
      const avg = averageOf(ratingOf(n));
      const level = V.levelOf(avg);
      const role = ROLE_LABELS[roleOf(n)];
      return `<li>
        <button class="name-btn" data-k="name-${i}" data-rate="${esc(n)}" aria-haspopup="dialog" aria-label="${esc(n)}, ${avg === null ? 'sem nota' : `média ${fmt(avg)}`}${role ? `, ${role.one.toLowerCase()}` : ''}. Abrir avaliação">
          <strong>${esc(n)}</strong>
          <small class="${avg === null ? '' : 'rated'}">${avg === null ? 'Avaliar' : icon('star') + fmt(avg)}${
            role ? `<span class="role"><span class="wide">${role.one}</span><span class="narrow">${role.short}</span></span>` : ''}</small>
        </button>
        <span class="pills" role="group" aria-label="Nível de ${esc(n)}">${[1, 2, 3, 4, 5].map((l) =>
          `<button data-k="lv-${i}-${l}" data-player="${esc(n)}" data-level="${l}" aria-pressed="${l === level}" aria-label="${l}, ${LEVELS[l - 1]}"><span>${l}</span></button>`).join('')}</span>
      </li>`;
    }).join(''));

    const unrated = list.filter((n) => averageOf(ratingOf(n)) === null).length;
    const missing = state.perTeam + 1 - list.length;
    $('levels-info').textContent = missing > 0
      ? 'Escolha menos jogadores por time ou volte e adicione mais gente.'
      : `${sizesText(list.length, state.perTeam)}, ${unrated ? `${unrated} sem nota` : 'todos com nota'}`;
    $('draw').disabled = missing > 0;
    $('draw').textContent = missing > 0 ? `${missing === 1 ? 'Falta' : 'Faltam'} ${missing} para ter 2 times` : 'Gerar times';
  }

  $('per-team').onchange = (e) => { state.perTeam = +e.target.value; save(); renderLevels(); };

  $('positions').onchange = (e) => { state.positions = e.target.checked; save(); renderLevels(); };

  $('levels').onclick = (e) => {
    const nameBtn = e.target.closest('[data-rate]');
    if (nameBtn) return openRating(nameBtn.dataset.rate, players());
    const pill = e.target.closest('[data-level]');
    if (!pill) return;
    const name = pill.dataset.player;
    const level = +pill.dataset.level;
    const current = ratingOf(name);
    const isCurrent = pill.getAttribute('aria-pressed') === 'true';
    const change = () => { setRating(name, flat(isCurrent ? null : level)); renderLevels(); };
    // O nível rápido substitui todas as notas; se elas eram diferentes, dá para desfazer.
    if (isDetailed(current)) undoable(`Notas de ${name} ${isCurrent ? 'apagadas' : `agora são todas ${level}`}`, change);
    else { change(); save(); }
  };

  $('draw').onclick = () => {
    register(players());
    draw(players());
    location.hash = '#times';
  };

  // ---------- Notas individuais ----------

  let rating = null; // { name, values, list, store }; list é a ordem do "próximo"

  const renderSkills = () => {
    $('rate-skills').innerHTML = skills().map((s) => `
    <fieldset data-skill="${s}">
      <legend>${SKILL_LABELS[s]}<span></span></legend>
      <div class="stars">${[0, 1, 2, 3, 4, 5].map((v) => `
        <label class="${v ? '' : 'zero'}" data-v="${v}">
          <input type="radio" name="${s}" value="${v}" aria-label="${v === 1 ? '1 estrela' : `${v} estrelas`}">
          ${v ? icon('star') : '<span aria-hidden="true">0</span>'}
        </label>`).join('')}</div>
    </fieldset>`).join('');
  };

  function openRating(name, list, store = ratings()) {
    rating = { name, list, store, values: { ...Object.fromEntries(V.ADVANCED_SKILLS.map((s) => [s, null])), levantador: false, posicao: null, ...ratingOf(name, store) } };
    $('rate-name').textContent = name;
    $('rate-next').hidden = list.indexOf(name) === list.length - 1;
    $('rate-save').className = `btn ${$('rate-next').hidden ? 'primary' : 'outline'}`;
    $('rate-advanced').checked = state.advanced;
    renderSkills();
    renderRating();
    if (!$('rate').open) $('rate').showModal();
    const first = $('rate-skills').querySelector('[name=saque]:checked') || $('rate-skills').querySelector('[name=saque]');
    first.focus({ focusVisible: false });
  }

  function renderRating() {
    const avg = averageOf(rating.values);
    $('rate-avg').textContent = avg === null ? '–' : fmt(avg);
    $('rate-level').textContent = avg === null ? 'Sem nota, conta como Intermediário' : LEVELS[V.levelOf(avg) - 1];
    $('rate-setter').checked = rating.values.levantador;
    const inRegistry = shown === 'jogadores';
    $('rate-setter-info').textContent = inRegistry || hasRoles() ? 'Os levantadores são divididos entre os times.' : 'Não conta no sorteio de duplas.';
    $('rate-position').hidden = !inRegistry && !usesPositions();
    $('rate-position').querySelectorAll('input').forEach((input) => {
      // Levantador já é uma posição: nenhuma das outras fica marcada.
      input.checked = !rating.values.levantador && input.value === (rating.values.posicao || '');
    });
    $('rate-clear').style.visibility = avg === null ? 'hidden' : '';
    for (const s of skills()) {
      const value = rating.values[s];
      const box = $('rate-skills').querySelector(`[data-skill=${s}]`);
      box.querySelector('legend span').textContent = value === null ? 'sem nota' : `${value} de 5`;
      box.querySelectorAll('label').forEach((l) => {
        const v = +l.dataset.v;
        l.classList.toggle('on', value !== null && (v ? v <= value : value === 0));
        l.querySelector('input').checked = v === value;
      });
    }
  }

  $('rate-skills').onchange = (e) => { rating.values[e.target.name] = +e.target.value; renderRating(); };
  $('rate-advanced').onchange = (e) => {
    state.advanced = e.target.checked;
    save();
    renderSkills();
    renderRating();
    STEPS[shown](); // as médias da lista atrás da janela também mudam
  };
  $('rate-setter').onchange = (e) => {
    rating.values.levantador = e.target.checked;
    if (e.target.checked) rating.values.posicao = null;
    renderRating();
  };
  $('rate-position').onchange = (e) => {
    rating.values.posicao = e.target.value || null;
    rating.values.levantador = false;
    renderRating();
  };
  $('rate-clear').onclick = () => {
    Object.assign(rating.values, flat(null));
    renderRating();
    $('rate-skills').querySelector('input').focus();
  };
  $('rate-cancel').onclick = () => $('rate').close();
  $('rate').onclick = (e) => { if (e.target === $('rate')) $('rate').close(); };
  $('rate-form').onsubmit = (e) => {
    e.preventDefault();
    const { name, values, list, store } = rating;
    setRating(name, values, store);
    save();
    STEPS[shown]();
    const next = list[list.indexOf(name) + 1];
    if (e.submitter?.value === 'next' && next) openRating(next, list, store);
    else $('rate').close();
  };
  $('rate').onclose = () => {
    // A lista foi redesenhada: devolve o foco para o nome avaliado.
    [...$(`step-${shown}`).querySelectorAll('[data-rate]')].find((b) => b.dataset.rate === rating.name)?.focus();
  };

  // ---------- 3. Times ----------

  function draw(names, previous) {
    const drawn = V.drawTeams(names, state.perTeam, ratingOf, {
      previous,
      roleOf,
      skills: skills(),
    });
    state.teams = drawn.map((list, i) => ({ name: state.teams[i]?.name || `Time ${i + 1}`, players: list }));
    picked = null;
    save();
  }

  const BENCH = -1;
  const groupAt = (i) => (i === BENCH ? state.bench : state.teams[i].players);
  function locate(name) {
    const team = state.teams.findIndex((t) => t.players.includes(name));
    return team >= 0 || state.bench.includes(name) ? team : null; // -1 é "de fora"
  }
  const groupName = (i) => (i === BENCH ? 'De fora' : state.teams[i].name);

  function move(name, to) {
    const from = locate(name);
    picked = null;
    if (from === null || from === to) return renderTeams();
    undoable(to === BENCH ? `${name} ficou de fora` : `${name} foi para ${groupName(to)}`, () => {
      const list = groupAt(from);
      list.splice(list.indexOf(name), 1);
      groupAt(to).push(name);
      renderTeams();
    });
  }

  function swap(a, b) {
    const ga = locate(a);
    const gb = locate(b);
    picked = null;
    if (ga === gb) return renderTeams();
    undoable(`${a} e ${b} trocaram de lugar`, () => {
      const la = groupAt(ga);
      const lb = groupAt(gb);
      const ia = la.indexOf(a);
      const ib = lb.indexOf(b);
      la[ia] = b;
      lb[ib] = a;
      renderTeams();
    });
  }

  function renderTeams() {
    const playing = state.teams.reduce((s, t) => s + t.players.length, 0);
    const playerRow = (n) => `<li class="player ${n === picked ? 'picked' : ''}" data-player="${esc(n)}">
      <button data-k="p-${esc(n)}" aria-pressed="${n === picked}">${esc(n)}</button>${roleOf(n) ? `<span class="role">${ROLE_LABELS[roleOf(n)].one}</span>` : ''}<span class="grip" aria-hidden="true">${icon('grip')}</span></li>`;

    $('teams-info').textContent = `${plural(playing, 'jogador', 'jogadores')} em ${plural(state.teams.length, 'time', 'times')}`;
    fill($('teams'), state.teams.map((t, i) => {
      const avg = V.teamAverage(t.players, ratingOf, skills());
      return `<article class="team" data-team="${i}">
        <header><h4>${esc(t.name)}</h4>
          <button class="icon-btn" data-k="ren-${i}" data-rename="${i}" aria-label="Mudar o nome de ${esc(t.name)}">${icon('pencil')}</button>
          ${avg === null ? '' : `<span class="avg">média ${fmt(avg)}</span>`}</header>
        ${t.players.length ? `<ul>${t.players.map(playerRow).join('')}</ul>` : '<p class="muted empty">Time vazio. Arraste alguém para cá.</p>'}
        <footer><button class="icon-btn" data-k="del-${i}" data-delete="${i}" aria-label="Excluir ${esc(t.name)}" title="Excluir time">${icon('trash')}</button></footer>
      </article>`;
    }).join('')
      + (state.bench.length ? `<article class="team bench" data-team="${BENCH}"><header><h4>De fora</h4></header><ul>${state.bench.map(playerRow).join('')}</ul></article>` : '')
      + `<button class="add-team" data-k="add" data-add>${icon('plus')}Adicionar time</button>`);

    const text = V.shareText(state.teams);
    $('whats').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    $('redraw').disabled = playing <= state.perTeam;
    renderSelection();
  }

  function renderSelection() {
    const el = $('selection');
    el.hidden = !picked;
    if (!picked) return;
    $('toast').hidden = true;
    const from = locate(picked);
    const targets = state.teams.map((t, i) => i).filter((i) => i !== from);
    el.innerHTML = `<span><b>${esc(picked)}</b>: toque em outro nome para trocar</span>
      ${targets.length ? `<select aria-label="Mover ${esc(picked)} para"><option value="">Mover para…</option>${targets.map((i) => `<option value="${i}">${esc(groupName(i))}</option>`).join('')}</select>` : ''}
      ${from === BENCH ? '' : '<button class="btn" data-out>Tirar da pelada</button>'}
      <button class="btn" data-cancel>Cancelar</button>`;
  }

  $('selection').onchange = (e) => { if (e.target.value !== '') move(picked, +e.target.value); };
  $('selection').onclick = (e) => {
    if (e.target.closest('[data-out]')) move(picked, BENCH);
    else if (e.target.closest('[data-cancel]')) { picked = null; renderTeams(); }
  };

  let justDragged = false;
  $('teams').onclick = (e) => {
    if (justDragged) return;
    const hit = (attr) => e.target.closest(`[data-${attr}]`)?.dataset[attr];
    if (hit('add') !== undefined) {
      const used = new Set(state.teams.map((t) => t.name));
      let n = state.teams.length + 1;
      while (used.has(`Time ${n}`)) n++;
      state.teams.push({ name: `Time ${n}`, players: [] });
      save();
      return renderTeams();
    }
    if (hit('rename') !== undefined) return rename(+hit('rename'));
    if (hit('delete') !== undefined) {
      const i = +hit('delete');
      const { name, players: list } = state.teams[i];
      return undoable(`${name} excluído${list.length ? '. Os jogadores ficaram de fora' : ''}`, () => {
        state.teams.splice(i, 1);
        state.bench.push(...list);
        picked = null;
        renderTeams();
      });
    }
    const player = hit('player');
    if (player === undefined) return;
    if (picked && picked !== player) swap(picked, player);
    else { picked = picked === player ? null : player; renderTeams(); }
  };

  function rename(i) {
    const h = $('teams').querySelector(`[data-team="${i}"] h4`);
    const input = document.createElement('input');
    input.value = state.teams[i].name;
    input.maxLength = 30;
    input.setAttribute('aria-label', 'Nome do time');
    h.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      if (keep && input.value.trim()) {
        const old = state.teams[i].name;
        state.teams[i].name = input.value.trim();
        state.match.sides = state.match.sides.map((s) => (s === old ? state.teams[i].name : s));
      }
      save();
      renderTeams();
    };
    input.onblur = () => finish(true);
    input.onkeydown = (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
      if (done) $('teams').querySelector(`[data-rename="${i}"]`)?.focus();
    };
  }

  // Arrastar: no mouse pela linha toda; no toque só pela alça, para não travar a rolagem.
  $('teams').addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.player');
    if (!row || e.button !== 0 || (e.pointerType !== 'mouse' && !e.target.closest('.grip'))) return;
    const name = row.dataset.player;
    const { clientX: x0, clientY: y0, pointerId } = e;
    let ghost = null;
    let over = null;
    let x = x0;
    let y = y0;
    let frame = 0;

    const track = () => {
      const card = document.elementFromPoint(x, y)?.closest('.team') || null;
      if (card !== over) {
        over?.classList.remove('over');
        card?.classList.add('over');
        over = card;
      }
      ghost.style.transform = `translate(${x + 12}px, ${y - 22}px)`;
    };
    const autoScroll = () => {
      const edge = 70;
      const dy = y < edge ? y - edge : y > innerHeight - edge ? y - innerHeight + edge : 0;
      if (dy) { scrollBy(0, dy / 5); track(); }
      frame = requestAnimationFrame(autoScroll);
    };
    const onMove = (ev) => {
      if (ev.pointerId !== pointerId) return;
      x = ev.clientX;
      y = ev.clientY;
      if (!ghost) {
        if (Math.hypot(x - x0, y - y0) < 6) return;
        ghost = document.createElement('div');
        ghost.className = 'ghost-player';
        ghost.textContent = name;
        document.body.append(ghost);
        document.body.classList.add('dragging');
        autoScroll();
      }
      track();
    };
    const end = (ev) => {
      if (ev.pointerId !== pointerId) return;
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      cancelAnimationFrame(frame);
      if (!ghost) return;
      ghost.remove();
      document.body.classList.remove('dragging');
      over?.classList.remove('over');
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      if (ev.type === 'pointerup' && over) move(name, +over.dataset.team);
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });

  $('redraw').onclick = () => undoable('Times gerados de novo', () => {
    draw(state.teams.flatMap((t) => t.players), state.teams.map((t) => t.players));
    renderTeams();
  });

  $('copy').onclick = async () => {
    const text = V.shareText(state.teams);
    try {
      await navigator.clipboard.writeText(text);
      toast('Times copiados');
    } catch {
      toast('O navegador bloqueou a cópia. Use "Enviar no WhatsApp".');
    }
  };
  $('new-list').onclick = () => undoable('Lista nova. As notas continuam salvas', () => {
    setText('');
    location.hash = '#lista';
  });

  // ---------- Jogadores cadastrados ----------

  function renderPlayers() {
    const all = registered();
    const query = V.keyOf($('search').value);
    const list = all.filter((n) => V.keyOf(n).includes(query));
    $('search-box').hidden = all.length < 8 && !query;
    $('players-info').textContent = all.length
      ? `${plural(all.length, 'jogador cadastrado', 'jogadores cadastrados')}. Toque em um nome para mudar as notas ou a posição.`
      : 'Ninguém cadastrado ainda. Quem entra em um sorteio aparece aqui, ou adicione abaixo.';
    fill($('registry'), list.length ? list.map((n, i) => {
      const r = ratingOf(n, state.ratings);
      const avg = averageOf(r);
      const role = ROLE_LABELS[r.levantador ? 'levantador' : r.posicao];
      return `<li>
        <button class="name-btn" data-k="reg-${i}" data-rate="${esc(n)}" aria-haspopup="dialog">
          <span class="who"><strong>${esc(n)}</strong>${role ? `<small class="role">${role.one}</small>` : ''}</span>
          <span class="score">${avg === null ? '<small>Avaliar</small>' : icon('star') + fmt(avg)}</span>
        </button>
        <button class="icon-btn" data-k="unreg-${i}" data-unregister="${esc(n)}" aria-label="Excluir ${esc(n)} do cadastro" title="Excluir do cadastro">${icon('trash')}</button>
      </li>`;
    }).join('') : all.length ? '<li class="muted none">Nenhum jogador com esse nome.</li>' : '');
  }

  $('search').oninput = renderPlayers;
  $('registry').onclick = (e) => {
    const gone = e.target.closest('[data-unregister]')?.dataset.unregister;
    if (gone) {
      return undoable(`${gone} saiu do cadastro`, () => {
        delete state.ratings[V.keyOf(gone)];
        renderPlayers();
      });
    }
    const name = e.target.closest('[data-rate]')?.dataset.rate;
    if (!name) return;
    const query = V.keyOf($('search').value);
    openRating(name, registered().filter((n) => V.keyOf(n).includes(query)), state.ratings);
  };
  $('register-form').onsubmit = (e) => {
    e.preventDefault();
    const names = $('register').value.split(/[,;]/).map(V.cleanName).filter(Boolean);
    if (!names.length) return $('register').focus();
    const fresh = names.filter((n) => !ratingOf(n, state.ratings));
    fresh.forEach((n) => setRating(n, null, state.ratings));
    $('register').value = '';
    $('search').value = '';
    save();
    renderPlayers();
    if (!fresh.length) toast(names.length === 1 ? `${names[0]} já está no cadastro` : 'Todos já estão no cadastro');
    else if (names.length === 1) openRating(fresh[0], [fresh[0]], state.ratings);
    else toast(plural(fresh.length, 'jogador adicionado', 'jogadores adicionados'));
  };

  // ---------- Grupos ----------

  const groupSize = (g) => plural(Object.keys(g.data.ratings).length, 'jogador', 'jogadores');
  const sameName = (name, except) => db.groups.some((g) => g !== except && V.keyOf(g.name) === V.keyOf(name));
  const freeName = (name) => V.uniqueNames([...db.groups.map((g) => g.name), name]).at(-1);

  function goHome() {
    if (location.hash === '#inicio') render();
    else location.hash = '#inicio';
  }

  function renderGroups() {
    fill($('groups'), db.groups.map((g, i) => {
      const current = g === activeGroup();
      const name = esc(g.name);
      return `<li data-group="${esc(g.id)}">
        <button class="name-btn" data-k="group-${i}" data-open ${current ? 'aria-current="true"' : ''}>
          <strong>${name}</strong><small>${groupSize(g)}${current ? '<b>Em uso</b>' : ''}</small></button>
        <button class="icon-btn" data-k="gshare-${i}" data-share aria-label="Compartilhar ${name}" title="Compartilhar">${icon('share')}</button>
        <button class="icon-btn" data-k="gren-${i}" data-rename-group aria-label="Mudar o nome de ${name}" title="Mudar o nome">${icon('pencil')}</button>
        <button class="icon-btn" data-k="gdel-${i}" data-delete-group aria-label="Excluir ${name}" title="Excluir grupo">${icon('trash')}</button>
      </li>`;
    }).join(''));
  }

  $('groups').onclick = (e) => {
    const group = db.groups.find((g) => g.id === e.target.closest('[data-group]')?.dataset.group);
    if (!group) return;
    if (e.target.closest('[data-open]')) {
      openGroup(group.id);
      goHome();
    } else if (e.target.closest('[data-share]')) shareGroup(group);
    else if (e.target.closest('[data-rename-group]')) renameGroup(group);
    else if (e.target.closest('[data-delete-group]')) {
      undoable(`Grupo ${group.name} excluído`, () => {
        db.groups = db.groups.filter((g) => g !== group);
        if (!db.groups.length) db.groups.push(newGroup(FIRST_GROUP));
        openGroup(activeGroup().id);
        render();
      });
    }
  };

  $('group-form').onsubmit = (e) => {
    e.preventDefault();
    const name = V.cleanGroupName($('group-name').value);
    if (!name) return $('group-name').focus();
    if (sameName(name)) return toast(`Você já tem um grupo chamado ${name}`);
    const group = newGroup(name);
    db.groups.push(group);
    $('group-name').value = '';
    openGroup(group.id);
    goHome();
    toast(`Grupo ${name} criado`);
  };

  let renaming = null;
  function renameGroup(group) {
    renaming = group.id;
    $('rename-name').value = group.name;
    $('rename-error').textContent = '';
    $('rename').showModal();
    $('rename-name').select();
  }
  $('rename-form').onsubmit = (e) => {
    e.preventDefault();
    const group = db.groups.find((g) => g.id === renaming);
    const name = V.cleanGroupName($('rename-name').value);
    if (!name || sameName(name, group)) {
      $('rename-error').textContent = name ? 'Você já tem um grupo com esse nome.' : 'Escreva um nome para o grupo.';
      return $('rename-name').focus();
    }
    group.name = name;
    save();
    render();
  };

  /** Link só serve se o outro celular conseguir abrir este endereço. */
  const isOnline = () => location.protocol === 'https:' && !/^(localhost|127\.0\.0\.1)$|\.localhost$/.test(location.hostname);

  let sharing = '';
  function shareGroup(group) {
    if (!Object.keys(group.data.ratings).length) return toast(`${group.name} ainda não tem jogadores para compartilhar`);
    const code = V.encodeGroup({ id: group.id, name: group.name, ratings: group.data.ratings, advanced: group.data.advanced });
    sharing = `*Grupo de vôlei: ${group.name}* (${groupSize(group)})\n\n${isOnline()
      ? `Abra este link para receber os jogadores com as notas. Se o app já está instalado no iPhone, copie esta mensagem e cole em "Receber grupo".\n${location.origin}${location.pathname}#grupo=${code}`
      : `Copie esta mensagem inteira. No app, toque no nome do grupo, no topo da tela, depois em "Receber grupo", e cole.\n\n${code}`}`;
    $('share-title').textContent = group.name;
    $('share-info').textContent = `Vão ${groupSize(group)}, com notas e posições. A lista do dia, os times e o placar não vão.`;
    $('share-whats').href = `https://wa.me/?text=${encodeURIComponent(sharing)}`;
    $('share').showModal();
  }
  $('share-whats').onclick = () => $('share').close();
  $('share-copy').onclick = async () => {
    let copied = true;
    try { await navigator.clipboard.writeText(sharing); } catch { copied = false; }
    $('share').close();
    toast(copied ? 'Mensagem copiada' : 'O navegador bloqueou a cópia. Use "Enviar no WhatsApp".');
  };

  let received = null;
  function openReceive(text = '') {
    $('receive-text').value = text;
    renderReceive();
    if (!$('receive').open) $('receive').showModal();
    (received ? $('receive-save') : $('receive-text')).focus({ focusVisible: false });
  }
  function renderReceive() {
    const text = $('receive-text').value;
    received = V.decodeGroup(text);
    const mine = received && db.groups.find((g) => g.id === received.id);
    const count = received && plural(Object.keys(received.ratings).length, 'jogador', 'jogadores');
    $('receive-info').textContent = !text.trim() ? ''
      : !received ? 'Não achei um grupo nesse texto. Copie a mensagem inteira, até o fim do código, e cole de novo.'
        : mine ? `${received.name}, com ${count}. Você já tem esse grupo${mine.name === received.name ? '' : ` como ${mine.name}`}. Ao atualizar, valem as notas recebidas, e quem só existe aqui continua.`
          : `${received.name}, com ${count}.`;
    $('receive-info').classList.toggle('found-group', !!received);
    $('receive-save').textContent = mine ? 'Atualizar o meu' : 'Salvar grupo';
    $('receive-save').disabled = !received;
    $('receive-copy').hidden = !mine;
  }
  $('receive-open').onclick = () => openReceive();
  $('receive-text').oninput = renderReceive;
  $('receive-paste').onclick = async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { /* sem permissão: cola manualmente */ }
    if (text.trim()) return openReceive(text);
    $('receive-info').textContent = 'Não deu para ler a área de transferência. Cole direto na caixa de texto.';
    $('receive-text').focus();
  };
  $('receive-form').onsubmit = (e) => {
    e.preventDefault();
    if (!received) return;
    const { id, name, advanced, ratings: cards } = received;
    const mine = db.groups.find((g) => g.id === id);
    $('receive').close();
    if (mine && e.submitter?.value !== 'copy') {
      return undoable(`Grupo ${mine.name} atualizado`, () => {
        mine.data.ratings = V.mergeRatings(mine.data.ratings, cards);
        mine.data.advanced ||= advanced;
        openGroup(id);
        goHome();
      });
    }
    // Quem acabou de abrir o app não precisa ficar com um grupo vazio sobrando.
    db.groups = db.groups.filter((g) => g.name !== FIRST_GROUP || g.data.text || g.data.extras.length
      || g.data.teams.length || g.data.match.scores.some(Boolean) || Object.keys(g.data.ratings).length);
    const group = { ...newGroup(freeName(name), { ratings: cards, advanced }), ...(mine ? {} : { id }) };
    db.groups.push(group);
    openGroup(group.id);
    goHome();
    toast(`Grupo ${group.name} salvo`);
  };

  for (const id of ['rename', 'share', 'receive', 'end-match', 'choose']) {
    $(id).onclick = (e) => { if (e.target === $(id) || e.target.closest('[data-close]')) $(id).close(); };
  }

  // ---------- Placar ----------

  const matchPlayers = (side) => state.teams.find((t) => t.name === state.match.sides[side])?.players || [];
  const scoreText = () => {
    const { sides, scores } = state.match;
    return `${sides[0]} (${scores[0]}) x (${scores[1]}) ${sides[1]}`;
  };
  const started = () => state.match.scores.some(Boolean);

  const SETUP_LABELS = { 0: 'Primeiro time', 1: 'Segundo time', target: 'Pontos para vencer' };
  /** O que se pode escolher em cada campo do alto do placar: valor → texto. */
  function setupField(which) {
    const m = state.match;
    const options = which === 'target'
      ? [...new Set([10, 12, 15, 18, 21, 25, m.target])].sort((a, b) => a - b).map((n) => [String(n), `Até ${n}`])
      : [...new Set([m.sides[which], ...state.teams.map((t) => t.name)])].map((n) => [n, n]);
    return { label: SETUP_LABELS[which], options: new Map(options), value: String(which === 'target' ? m.target : m.sides[which]) };
  }

  function renderScore() {
    const m = state.match;
    const names = state.teams.map((t) => t.name);
    // Placar zerado acompanha os times do último sorteio.
    if (names.length >= 2 && !started()) {
      m.sides.forEach((s, i) => {
        if (!names.includes(s) || (i === 1 && s === m.sides[0])) m.sides[i] = names.find((n) => n !== m.sides[1 - i]) ?? names[i];
      });
    }
    const win = V.winner(m.scores, m.target);

    // Na horizontal, a lista do navegador abriria em pé: ali quem abre é uma janela do app, que gira junto.
    const field = (which) => {
      const { label, options, value } = setupField(which);
      return wide
        ? `<button class="choose" data-k="setup-${which}" data-choose="${which}" aria-haspopup="dialog" aria-label="${label}: ${esc(options.get(value))}"><span>${esc(options.get(value))}</span>${icon('down')}</button>`
        : `<select data-k="setup-${which}" data-setup="${which}" aria-label="${label}">${[...options].map(([v, text]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
    };
    fill($('match-setup'), [0, 1].map((i) => (names.length >= 2 ? field(i)
      : `<input data-k="setup-${i}" data-setup="${i}" aria-label="${SETUP_LABELS[i]}" value="${esc(m.sides[i])}" maxlength="30">`))
      .join('<span class="muted">x</span>') + field('target'));

    fill($('board'), [0, 1].map((i) => `
      <div class="side ${win === i ? 'won' : ''}">
        <button class="point" data-k="point-${i}" data-point="${i}" ${win === null ? '' : 'aria-disabled="true"'} aria-label="Ponto para ${esc(m.sides[i])}, está com ${m.scores[i]}">
          <span class="side-name">${esc(m.sides[i])}</span>
          <span class="points">${m.scores[i]}</span>
          <span class="side-players">${matchPlayers(i).map((n) => `<span>${esc(n)}</span>`).join('')}</span>
        </button>
        <button class="icon-btn ring minus" data-k="minus-${i}" data-minus="${i}" ${m.scores[i] ? '' : 'disabled'} aria-label="Tirar um ponto de ${esc(m.sides[i])}">${icon('minus')}</button>
      </div>`).join(''));

    $('match-info').textContent = win === null
      ? 'Vence com 2 de vantagem.'
      : `${m.sides[win]} venceu por ${m.scores[win]} a ${m.scores[1 - win]}`;
    $('match-info').classList.toggle('win', win !== null);
    // Na horizontal há também o atalho para nova partida; em pé, ela está na pergunta do Terminar.
    $('match-new').hidden = !wide;
    $('match-new').className = `btn ${win === null ? 'outline' : 'primary'}`;
    $('match-end').className = `btn ${win === null || wide ? 'outline' : 'primary'}`;
    $('match-end').disabled = $('match-new').disabled = !started();
  }

  /** Soma ou tira um ponto. Devolve false se não dá: partida vencida ou placar em zero. */
  function changeScore(side, delta) {
    const { scores, target } = state.match;
    if (delta > 0 ? V.winner(scores, target) !== null : !scores[side]) return false;
    scores[side] += delta;
    save();
    renderScore();
    return true;
  }

  // Deslizar em um lado: para cima soma, para baixo tira. Um ponto por gesto.
  const SWIPE = 40;
  const touches = new Map();
  let swiped = false;
  const isTurned = () => wide && matchMedia('(orientation: portrait)').matches;

  $('board').addEventListener('pointerdown', (e) => {
    const side = e.target.closest('.side');
    if (!side || e.button) return;
    swiped = false;
    touches.set(e.pointerId, { side: [...$('board').children].indexOf(side), x: e.clientX, y: e.clientY });
  });
  document.addEventListener('pointercancel', (e) => touches.delete(e.pointerId));
  document.addEventListener('pointerup', (e) => {
    const from = touches.get(e.pointerId);
    if (!from) return;
    touches.delete(e.pointerId);
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    // Com o placar girado, "para cima" de quem olha é a direita da tela.
    const [up, across] = isTurned() ? [dx, dy] : [-dy, dx];
    if (Math.abs(up) < SWIPE || Math.abs(up) < Math.abs(across)) return;
    swiped = true;
    if (!changeScore(from.side, up > 0 ? 1 : -1) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    $('board').querySelectorAll('.points')[from.side].animate(
      [{ translate: `0 ${up > 0 ? 28 : -28}px`, opacity: .3 }, { translate: '0 0', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  });
  $('board').onclick = (e) => {
    if (swiped && e.detail) return; // clique que sobra no fim do gesto (detail 0 é teclado)
    const point = e.target.closest('[data-point]');
    const minus = e.target.closest('[data-minus]');
    if (point) changeScore(+point.dataset.point, 1);
    else if (minus) changeScore(+minus.dataset.minus, -1);
  };

  /** Placar na horizontal, em tela cheia. O giro é por CSS: funciona com a rotação travada e no iPhone. */
  let wide = false;
  function setWide(on) {
    if (wide === on) return;
    wide = on;
    document.body.classList.toggle('score-wide', on);
    const label = on ? 'Voltar para a vertical' : 'Ver na horizontal';
    $('score-wide').setAttribute('aria-label', label);
    $('score-wide').title = label;
    if (shown === 'placar') renderScore();
  }
  // Virar entra no histórico: o botão voltar do Android sai deste modo em vez de sair do placar.
  const leaveWide = () => (history.state?.wide ? history.back() : setWide(false));
  $('score-wide').onclick = () => {
    if (wide) return leaveWide();
    history.pushState({ wide: true }, '');
    setWide(true);
  };
  addEventListener('popstate', () => { if (!history.state?.wide) setWide(false); });
  addEventListener('keydown', (e) => { if (wide && e.key === 'Escape' && !document.querySelector('dialog[open]')) leaveWide(); });

  /** O app instalado fica sempre em pé, e só o placar vira. O manifesto pede o mesmo, mas demora a valer em quem já instalou. */
  async function keepPortrait() {
    if (document.visibilityState !== 'visible' || !matchMedia('(display-mode: standalone)').matches) return;
    try { await screen.orientation.lock('portrait'); } catch { /* iPhone e computador não deixam travar */ }
  }
  document.addEventListener('visibilitychange', keepPortrait);
  keepPortrait();
  function changeSetup(which, value) {
    const m = state.match;
    if (which === 'target') {
      m.target = +value;
      save();
      return renderScore();
    }
    const side = +which;
    if (value === m.sides[side]) return;
    const change = () => {
      if (m.sides[1 - side] === value) m.sides[1 - side] = m.sides[side];
      m.sides[side] = value;
      m.scores = [0, 0];
      renderScore();
    };
    if (started()) undoable('Outro time em quadra, placar zerado', change);
    else { change(); save(); }
  }
  $('match-setup').onchange = (e) => {
    const which = e.target.dataset.setup;
    if (e.target.tagName === 'SELECT') return changeSetup(which, e.target.value);
    const name = e.target.value.trim(); // só muda o nome, a partida é a mesma
    if (name) state.match.sides[which] = name;
    save();
    renderScore();
  };
  let choosing = null;
  $('match-setup').onclick = (e) => {
    choosing = e.target.closest('[data-choose]')?.dataset.choose;
    if (!choosing) return;
    const { label, options, value } = setupField(choosing);
    $('choose-title').textContent = label;
    $('choose-list').innerHTML = [...options].map(([v, text]) =>
      `<button type="button" class="btn ${v === value ? 'primary' : 'outline'}" data-value="${esc(v)}" ${v === value ? 'aria-current="true"' : ''}>${esc(text)}</button>`).join('');
    $('choose').showModal();
    $('choose-list').querySelector('[aria-current]').focus();
  };
  $('choose-list').onclick = (e) => {
    const option = e.target.closest('[data-value]');
    if (!option) return;
    $('choose').close();
    changeSetup(choosing, option.dataset.value);
  };

  const resetScore = () => {
    state.match.scores = [0, 0];
    renderScore();
  };
  const newMatch = () => undoable(`Nova partida. A anterior: ${scoreText()}`, resetScore);
  $('match-new').onclick = newMatch;
  $('match-end').onclick = () => {
    const { sides, scores, target } = state.match;
    const win = V.winner(scores, target);
    $('end-title').textContent = win === null ? 'Terminar a partida?' : `${sides[win]} venceu!`;
    $('end-info').textContent = `${scoreText()}. O placar será zerado. O que você quer fazer agora?`;
    $('end-match').showModal();
    $('end-new').focus();
  };
  $('end-new').onclick = () => { $('end-match').close(); newMatch(); };
  $('end-home').onclick = () => {
    $('end-match').close();
    undoable(`Partida encerrada: ${scoreText()}`, resetScore);
    location.hash = '#inicio';
  };

  /** No placar, a tela do celular não apaga (onde o navegador permite). */
  let wakeLock = null;
  async function keepAwake() {
    const wanted = shown === 'placar' && document.visibilityState === 'visible';
    try {
      if (wanted && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock?.request('screen');
      else if (!wanted) { await wakeLock?.release(); wakeLock = null; }
    } catch { /* sem suporte ou bateria fraca: a tela apaga normalmente */ }
  }
  document.addEventListener('visibilitychange', keepAwake);

  // ---------- Início ----------

  /** O sorteador reabre onde faz sentido: nos times prontos, se houver. */
  const drawHash = () => (state.teams.length ? '#times' : '#lista');

  function renderHome() {
    const waiting = players().length;
    const count = registered().length;
    $('home-draw').href = drawHash();
    $('home-draw-info').textContent = state.teams.length
      ? `${plural(state.teams.length, 'time pronto', 'times prontos')}. Toque para ver ou ajustar.`
      : waiting ? `${plural(waiting, 'jogador', 'jogadores')} na lista. Toque para continuar.`
        : 'Cole a lista do WhatsApp e divida os times por nível e posição.';
    $('home-players-info').textContent = count
      ? `${plural(count, 'cadastrado', 'cadastrados')}, com notas e posição`
      : 'Notas e posição de cada um';
    $('home-score-info').textContent = started()
      ? scoreText()
      : 'Marque os pontos da partida';
  }

  // ---------- Navegação ----------

  const STEPS = {
    inicio: renderHome, lista: renderList, niveis: renderLevels, times: renderTeams,
    jogadores: renderPlayers, placar: renderScore, grupos: renderGroups,
  };
  const TAB_OF = { lista: 'times', niveis: 'times', times: 'times', jogadores: 'jogadores', placar: 'placar' };
  let shown = null;

  function render() {
    const link = location.hash.startsWith('#grupo=') ? location.hash : '';
    if (link) history.replaceState(null, '', '#grupos'); // o código não fica no endereço
    let step = location.hash.slice(1);
    if (!Object.hasOwn(STEPS, step)) step = 'inicio';
    if (step === 'times' && !state.teams.length) step = 'niveis';
    if (step === 'niveis' && players().length < MIN_PLAYERS) step = 'lista';
    if (step !== (location.hash.slice(1) || 'inicio')) history.replaceState(null, '', `#${step}`);
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    if (step !== 'times') { picked = null; $('selection').hidden = true; }

    for (const name of Object.keys(STEPS)) $(`step-${name}`).hidden = name !== step;
    const before = shown;
    shown = step;
    STEPS[step]();
    $('nav').hidden = step === 'inicio';
    $('group-bar').hidden = step === 'grupos';
    $('group-now').textContent = $('home-group').textContent = activeGroup().name;
    $('nav-draw').href = drawHash();
    for (const tab of $('nav').querySelectorAll('[data-tab]')) {
      if (tab.dataset.tab === TAB_OF[step]) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    if (step !== 'placar') setWide(false);
    keepAwake();
    if (before && before !== step) {
      scrollTo(0, 0);
      $(`step-${step}`).querySelector('[tabindex="-1"]').focus({ preventScroll: true });
    }
    if (link) openReceive(link);
  }

  addEventListener('hashchange', render);
  // Cadastros de antes de guardar o nome: recupera da lista atual ou da própria chave.
  const known = new Map(players().map((n) => [V.keyOf(n), n]));
  for (const [key, r] of Object.entries(state.ratings)) {
    r.nome ??= known.get(key) || key.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
  }
  $('text').value = state.text;
  render();
})();
