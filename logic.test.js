// Rode com: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('./logic.js');

const names = (t) => V.parseList(t).players;

test('lista numerada com cabeçalho e espera', () => {
  const r = V.parseList('Vôlei de sábado 🏐\n8h às 10h\n\n1. Rafa\n2. Bia ✅\n3 - @Duda\n4) Léo (pago)\n5.\n\nLista de espera\n1. Ana\n2. Beto');
  assert.deepEqual(r, { players: ['Rafa', 'Bia', 'Duda', 'Léo'], waiting: 2 });
});

test('sem número, por linha ou por vírgula', () => {
  assert.deepEqual(names('Pelada de quinta\nRafa\nBia\nMaria Clara'), ['Rafa', 'Bia', 'Maria Clara']);
  assert.deepEqual(names('Rafa, Bia; Duda'), ['Rafa', 'Bia', 'Duda']);
  assert.deepEqual(V.parseList('Confirmados: Rafa, Bia\nEspera: Ana, Beto'), { players: ['Rafa', 'Bia'], waiting: 2 });
});

test('formatos comuns do WhatsApp', () => {
  assert.deepEqual(names('1️⃣ Rafa\n2️⃣ Bia'), ['Rafa', 'Bia']);
  assert.deepEqual(names('[30/12/2026 09:01] Zé: 1. Rafa\n2. *Bia*'), ['Rafa', 'Bia']);
  assert.deepEqual(names('1. Rafa 2. Bia, 3. Duda'), ['Rafa', 'Bia', 'Duda']);
  assert.deepEqual(names('Horário 19:30\nR$ 20\n01-Rafa\n02-Bia'), ['Rafa', 'Bia']);
  assert.deepEqual(names(''), []);
});

test('nomes repetidos continuam sendo duas pessoas', () => {
  assert.deepEqual(names('1. Ju\n2. ju\n3. Bia'), ['Ju', 'ju 2', 'Bia']);
});

test('média: zero conta, vazio não', () => {
  assert.equal(V.average({ saque: 0, defesa: 3, ataque: 3 }), 2);
  assert.equal(V.average({ saque: 4, defesa: null, ataque: 5 }), 4.5);
  assert.equal(V.average({ saque: 0, defesa: 0, ataque: 0 }), 0);
  assert.equal(V.average(undefined), null);
});

test('tamanho dos times', () => {
  assert.deepEqual(V.teamSizes(9, 4), [4, 4, 1]);
  assert.deepEqual(V.teamSizes(16, 4), [4, 4, 4, 4]);
});

test('sorteio mantém todo mundo e fica parelho', () => {
  const levels = [5, 4, 3, 2, 5, 3, 3, 2, 4, 4, 2, 3, 5, 3, 2, 3];
  const rating = (n) => { const l = levels[+n.slice(1)]; return { saque: l, defesa: l, ataque: l }; };
  const players = levels.map((_, i) => 'p' + i);
  for (let i = 0; i < 20; i++) {
    const teams = V.drawTeams(players, 4, rating);
    assert.deepEqual(teams.flat().sort(), players.slice().sort());
    const avgs = teams.map((t) => V.teamAverage(t, rating));
    assert.ok(Math.max(...avgs) - Math.min(...avgs) <= 0.25 + 1e-9, avgs.join());
  }
});

test('separa os especialistas quando a média é igual', () => {
  const rating = (n) => (n[0] === 'a' ? { saque: 3, defesa: 1, ataque: 5 } : { saque: 3, defesa: 5, ataque: 1 });
  const teams = V.drawTeams(['a1', 'a2', 'd1', 'd2'], 2, rating);
  for (const t of teams) assert.deepEqual(t.map((n) => n[0]).sort(), ['a', 'd']);
});

test('gerar de novo muda os times', () => {
  const players = Array.from({ length: 12 }, (_, i) => 'p' + i);
  const sig = (ts) => ts.map((t) => t.slice().sort().join()).sort().join('#');
  let prev = V.drawTeams(players, 4, () => undefined);
  for (let i = 0; i < 10; i++) {
    const next = V.drawTeams(players, 4, () => undefined, { previous: prev });
    assert.notEqual(sig(next), sig(prev));
    prev = next;
  }
});

test('sorteio grande é rápido', () => {
  const players = Array.from({ length: 80 }, (_, i) => 'p' + i);
  const start = Date.now();
  V.drawTeams(players, 2, (n) => ({ saque: n.length % 6, defesa: +n.slice(1) % 6, ataque: 3 }));
  assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
});

test('mensagem só tem nomes', () => {
  assert.equal(V.shareText([{ name: 'Time 1', players: ['Rafa', 'Bia'] }, { name: 'Vazio', players: [] }]), '*Time 1*\n1. Rafa\n2. Bia');
});

const settersPerTeam = (count, perTeam, setters, rating = () => undefined) => {
  const players = Array.from({ length: count }, (_, i) => 'p' + i);
  const isSetter = (n) => +n.slice(1) < setters;
  const teams = V.drawTeams(players, perTeam, rating, { roleOf: (n) => (isSetter(n) ? 'levantador' : null) });
  assert.deepEqual(teams.flat().sort(), players.slice().sort());
  return teams.map((t) => t.filter(isSetter).length);
};

test('posições necessárias por tamanho de time', () => {
  // levantador, ponteiro, central, oposto, líbero
  for (const size of [3, 4, 5, 6]) assert.equal(V.lineupFor(size).reduce((a, b) => a + b), size);
  assert.deepEqual(V.lineupFor(2), [0, 0, 0, 0, 0]);
  assert.deepEqual(V.lineupFor(6), [1, 2, 1, 1, 1]);
  assert.deepEqual(V.rolesNeeded(16, 4), [4, 8, 0, 4, 0]);
  assert.deepEqual(V.rolesNeeded(16, 3), [5, 10, 0, 0, 0]); // o time de 1 que sobra não pede
});

test('todas as posições são divididas entre os times', () => {
  const setup = (perTeam, teams, spare = 0) => {
    const roles = [];
    for (let t = 0; t < teams; t++) V.lineupFor(perTeam).forEach((n, i) => roles.push(...Array(n).fill(V.ROLES[i])));
    for (let i = 0; i < spare; i++) roles[i * 3] = null; // alguns sem posição
    const players = roles.map((_, i) => 'p' + i);
    const roleOf = (n) => roles[+n.slice(1)];
    const rating = (n) => ({ saque: +n.slice(1) % 6, defesa: +n.slice(1) % 4, ataque: +n.slice(1) % 5 });
    return V.drawTeams(players, perTeam, rating, { roleOf })
      .map((t) => V.ROLES.map((r) => t.filter((n) => roleOf(n) === r).length));
  };
  for (let i = 0; i < 20; i++) {
    for (const [perTeam, teams] of [[4, 4], [5, 3], [6, 3], [6, 6]]) {
      for (const counts of setup(perTeam, teams)) assert.deepEqual(counts, V.lineupFor(perTeam));
    }
    const partial = setup(6, 3, 4);
    V.ROLES.forEach((_, r) => {
      const c = partial.map((t) => t[r]);
      assert.ok(Math.max(...c) - Math.min(...c) <= 1, JSON.stringify(partial));
    });
  }
});

test('levantadores são divididos, mesmo com falta ou sobra', () => {
  // Levantadores todos fortes: o nível não pode juntar nem separar errado
  const rating = (n) => { const l = +n.slice(1) < 4 ? 5 : 1; return { saque: l, defesa: l, ataque: l }; };
  for (let i = 0; i < 20; i++) {
    assert.deepEqual(settersPerTeam(16, 4, 4, rating), [1, 1, 1, 1]);
    assert.deepEqual(settersPerTeam(12, 6, 4, rating), [2, 2]);
    assert.deepEqual(settersPerTeam(16, 4, 2).sort(), [0, 0, 1, 1]);
    assert.deepEqual(settersPerTeam(12, 4, 5).sort(), [1, 2, 2]);
    assert.deepEqual(settersPerTeam(16, 3, 5), [1, 1, 1, 1, 1, 0]);
    assert.deepEqual(settersPerTeam(18, 6, 3), [1, 1, 1]);
  }
});

test('com levantadores divididos, a média continua parelha', () => {
  const levels = [5, 4, 3, 2, 5, 3, 3, 2, 4, 4, 2, 3, 5, 3, 2, 3];
  const rating = (n) => { const l = levels[+n.slice(1)]; return { saque: l, defesa: l, ataque: l }; };
  const teams = V.drawTeams(levels.map((_, i) => 'p' + i), 4, rating, { roleOf: (n) => (+n.slice(1) < 4 ? 'levantador' : null) });
  const avgs = teams.map((t) => V.teamAverage(t, rating));
  assert.ok(Math.max(...avgs) - Math.min(...avgs) <= 0.5 + 1e-9, avgs.join());
});

test('placar: vence no alvo com 2 de vantagem', () => {
  assert.equal(V.winner([21, 19], 21), 0);
  assert.equal(V.winner([20, 21], 21), null);
  assert.equal(V.winner([22, 24], 21), 1);
  assert.equal(V.winner([20, 0], 21), null);
});

const card = (nome, saque, defesa, ataque, posicao = null) => ({
  saque, defesa, ataque, nome, levantador: posicao === 'levantador', posicao: posicao === 'levantador' ? null : posicao,
});
const GROUP = {
  id: 'abc123xyz9',
  name: 'Sábado na praia 🏐',
  advanced: false,
  ratings: {
    joao: card('João', 5, 0, null, 'levantador'),
    'cassia lima': card('Cássia Lima', 3, 4, 2, 'libero'),
    ze: card('Zé', null, null, null),
  },
};
/** Código com conferência certa, mas com o conteúdo que quisermos. */
const forge = (id, name, players) => V.encodeGroup({
  id, name, ratings: Object.fromEntries(players.map(([nome, [saque, defesa, ataque]]) => [nome, { nome, saque, defesa, ataque }])),
});

test('grupo: ida e volta, com acento, emoji, zero e sem nota', () => {
  assert.deepEqual(V.decodeGroup(V.encodeGroup(GROUP)), GROUP);
  assert.deepEqual(V.decodeGroup(V.encodeGroup({ ...GROUP, ratings: {} })), { ...GROUP, ratings: {} });
});

test('grupo: acha o código na mensagem inteira ou no link', () => {
  const code = V.encodeGroup(GROUP);
  assert.deepEqual(V.decodeGroup(`[31/12 10:00] Ana: *Grupo*\nCole tudo:\n\n${code}\n\nvaleu!`), GROUP);
  assert.deepEqual(V.decodeGroup(`https://exemplo.app/#grupo=${code}`), GROUP);
});

test('grupo: código cortado, alterado ou ausente não entra', () => {
  const code = V.encodeGroup(GROUP);
  assert.equal(V.decodeGroup(code.slice(0, -5)), null);
  assert.equal(V.decodeGroup(code.slice(0, 20) + (code[20] === 'A' ? 'B' : 'A') + code.slice(21)), null);
  for (const t of ['', '1. Rafa\n2. Bia', 'VOLEI1', 'VOLEI1aaaaaaabbbb']) assert.equal(V.decodeGroup(t), null);
});

test('grupo: conteúdo inválido é recusado mesmo com a conferência certa', () => {
  assert.ok(V.decodeGroup(forge('abc123', 'Ok', [['Rafa', [1, 2, 3]]])));
  assert.equal(V.decodeGroup(forge('abc123', 'Nota alta', [['Rafa', [9, 2, 3]]])), null);
  assert.equal(V.decodeGroup(forge('abc123', 'Quebrada', [['Rafa', [1.5, 2, 3]]])), null);
  assert.equal(V.decodeGroup(forge('abc123', 'Sem nome', [['', [1, 2, 3]]])), null);
  assert.equal(V.decodeGroup(forge('<b>', 'Id ruim', [])), null);
  assert.equal(V.decodeGroup(forge('abc123', '  ', [])), null);
});

test('grupo: atualizar usa a ficha recebida e mantém quem só existe aqui', () => {
  const mine = { rafa: card('Rafa', 1, 1, 1), bia: card('Bia', 4, 4, 4), duda: card('Duda', 2, 2, 2) };
  const theirs = { rafa: card('Rafa', 5, 5, 5, 'central'), bia: card('Bia', null, null, null), leo: card('Léo', null, null, null) };
  assert.deepEqual(V.mergeRatings(mine, theirs), { rafa: theirs.rafa, bia: mine.bia, duda: mine.duda, leo: theirs.leo });
  assert.equal(mine.rafa.saque, 1);
});

const full = (nome, saque, recepcao, levantamento, ataque, bloqueio, defesa) => ({
  nome, saque, recepcao, levantamento, ataque, bloqueio, defesa, levantador: false, posicao: null,
});

test('modo avançado: a média usa as seis notas, e o modo simples ignora as extras', () => {
  const r = full('Rafa', 5, 1, 1, 5, 1, 5);
  assert.equal(V.average(r), 5);
  assert.equal(V.average(r, V.ADVANCED_SKILLS), 3);
  // quem só tem as três notas continua com média no modo avançado
  assert.equal(V.average({ saque: 4, defesa: 3, ataque: 2 }, V.ADVANCED_SKILLS), 3);
});

test('modo avançado: o sorteio separa os bons de bloqueio', () => {
  const store = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p${i}`, i < 2 ? full(`p${i}`, 3, 3, 3, 1, 5, 3) : full(`p${i}`, 3, 3, 3, 3, 3, 3)]));
  for (let i = 0; i < 10; i++) {
    const teams = V.drawTeams(Object.keys(store), 4, (n) => store[n], { skills: V.ADVANCED_SKILLS });
    assert.deepEqual(teams.map((t) => t.filter((n) => store[n].bloqueio === 5).length), [1, 1]);
  }
});

test('modo avançado: vai no código do grupo', () => {
  const group = { ...GROUP, advanced: true, ratings: { rafa: full('Rafa', 5, 0, null, 4, 3, 2), ze: GROUP.ratings.ze } };
  assert.deepEqual(V.decodeGroup(V.encodeGroup(group)), group);
});

test('modo avançado: receber só as três notas não apaga as extras daqui', () => {
  const merged = V.mergeRatings({ rafa: full('Rafa', 1, 2, 3, 4, 5, 1) }, { rafa: card('Rafa', 5, 5, 5) });
  assert.deepEqual(merged.rafa, full('Rafa', 5, 2, 3, 5, 5, 5));
});
