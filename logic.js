// Regras do sorteador, sem nada de tela. Funciona no navegador (window.Volei) e no Node (testes).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Volei = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SKILLS = ['saque', 'defesa', 'ataque'];
  const ADVANCED_SKILLS = ['saque', 'recepcao', 'levantamento', 'ataque', 'bloqueio', 'defesa'];
  const EXTRA_SKILLS = ADVANCED_SKILLS.filter((s) => !SKILLS.includes(s));
  const DEFAULT_LEVEL = 3;

  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const keyOf = (name) => plain(name).replace(/\s+/g, ' ').trim();

  // ---------- Leitura da lista ----------

  const WAITING = /\b(espera|suplentes?|reservas?|nao v(ao|ai|ou)|ausentes?|desistentes?|desistencias?)\b/;
  const CONFIRMED = /\b(confirmad[oa]s?|titulares|presentes?|jogadores|lista principal)\b/;
  const NOISE = /\b(volei|volley|volleyball|pelada|racha|jogo|lista|quadra|local|endereco|data|horario|hora|horas|pix|valor|reais|segunda|terca|quarta|quinta|sexta|sabado|domingo|feira|galera|pessoal|bom dia|boa tarde|boa noite|vagas?)\b|r\$|https?:|\d\s*h\b|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}/;
  const NUMBERED = /^(\d{1,3})\s*(?:[.)\-–—:ºª°]+\s*|\s+)(?=[^\d\s])(.*)$/u;
  const EMPTY_SLOT = /^\d{1,3}\s*[.)\-–—:ºª°]*$/;

  function cleanLine(line) {
    return line
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
      .replace(/^\s*\[[^\]]*\d{1,2}:\d{2}[^\]]*\]\s*[^:]{1,40}:\s*/, '') // "[30/12 09:01] Fulano: "
      .replace(/(\d)\ufe0f?\u20e3/gu, '$1') // 1️⃣ vira 1
      .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\ufe0f\u200d]/gu, ' ')
      .replace(/[*_~`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanName(raw) {
    const name = raw
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\s[-–—]\s.*$/, '')
      .replace(/[@✓✔☑]/g, ' ')
      .replace(/^[\s\-–—•·.,:;>]+|[\s\-–—•·,:;]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40)
      .trim();
    return /\p{L}/u.test(name) ? name : '';
  }

  /** Nomes repetidos viram "Ju", "Ju 2", "Ju 3", para cada pessoa ter as próprias notas. */
  function uniqueNames(names) {
    const used = new Set();
    return names.map((name) => {
      let candidate = name;
      for (let i = 2; used.has(keyOf(candidate)); i++) candidate = `${name} ${i}`;
      used.add(keyOf(candidate));
      return candidate;
    });
  }

  /** Devolve { players: string[], waiting: number }. */
  function parseList(text) {
    const lines = text
      .split(/\r?\n/)
      .map(cleanLine)
      // "1. Rafa 2. Bia, 3. Duda" na mesma linha
      .flatMap((l) => (/^\d{1,3}\s*[.)]/.test(l) ? l.split(/[\s,;]+(?=\d{1,3}\s*[.)]\s*\p{L})/u) : [l]))
      .filter(Boolean);

    const isNumbered = lines.filter((l) => NUMBERED.test(l)).length >= 2;
    const players = [];
    let waiting = 0;
    let inWaiting = false;

    for (const line of lines) {
      if (EMPTY_SLOT.test(line)) continue;
      const match = line.match(NUMBERED);
      const p = plain(line);

      if (!match) {
        if (WAITING.test(p)) {
          inWaiting = true;
          // "Espera: Ana, Beto"
          const rest = line.includes(':') ? line.slice(line.indexOf(':') + 1) : '';
          waiting += rest.split(/[,;]/).map(cleanName).filter(Boolean).length;
          continue;
        }
        if (CONFIRMED.test(p)) {
          inWaiting = false;
          const rest = line.includes(':') ? line.slice(line.indexOf(':') + 1) : '';
          if (!isNumbered) players.push(...rest.split(/[,;]/).map(cleanName).filter(Boolean));
          continue;
        }
      }

      let names;
      if (isNumbered) {
        const bullet = /^[-–—•·]\s*\p{L}/u.test(line);
        if (match) names = [cleanName(match[2])];
        else if (bullet || (inWaiting && !NOISE.test(p))) names = [cleanName(line)];
        else continue;
      } else {
        if (NOISE.test(p) || /:$/.test(line)) continue;
        names = (match ? match[2] : line)
          .split(/[,;]/)
          .map(cleanName)
          .filter((n) => n.split(' ').length <= 4);
      }
      names = names.filter(Boolean);
      if (inWaiting) waiting += names.length;
      else players.push(...names);
    }
    return { players: uniqueNames(players), waiting };
  }

  // ---------- Notas ----------

  /** Média das notas preenchidas (0 a 5), ou null se nenhuma foi dada. Zero é nota. */
  function average(rating, skills = SKILLS) {
    const values = skills.map((s) => rating && rating[s]).filter((v) => typeof v === 'number');
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }

  const levelOf = (avg) => (avg === null ? null : Math.min(5, Math.max(1, Math.round(avg))));

  /** Vetor [média, ...habilidades]; o que falta usa a média, e quem não tem nota conta como 3. */
  function vectorOf(rating, skills) {
    const avg = average(rating, skills) ?? DEFAULT_LEVEL;
    return [avg, ...skills.map((s) => (rating && typeof rating[s] === 'number' ? rating[s] : avg))];
  }

  // ---------- Sorteio ----------

  /** 9 jogadores em times de 4 viram [4, 4, 1]. */
  function teamSizes(count, perTeam) {
    const sizes = Array(Math.floor(count / perTeam)).fill(perTeam);
    if (count % perTeam) sizes.push(count % perTeam);
    return sizes;
  }

  const ROLES = ['levantador', 'ponteiro', 'central', 'oposto', 'libero'];

  // Quantos de cada posição um time pede, na ordem de ROLES. Dupla (ou menos) não usa posição.
  const LINEUPS = { 3: [1, 2, 0, 0, 0], 4: [1, 2, 0, 1, 0], 5: [1, 2, 0, 1, 1], 6: [1, 2, 1, 1, 1] };
  const lineupFor = (size) => LINEUPS[size] || [0, 0, 0, 0, 0];

  /** Total de cada posição para todos os times, na ordem de ROLES. */
  const rolesNeeded = (count, perTeam) =>
    teamSizes(count, perTeam).reduce((sum, size) => sum.map((n, i) => n + lineupFor(size)[i]), [0, 0, 0, 0, 0]);

  function shuffle(items, rng) {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // A média geral pesa muito mais; as habilidades desempatam, com o mesmo peso total sejam 3 ou 6.
  const AVERAGE_WEIGHT = 10;
  const SKILLS_WEIGHT = 3;
  // Dividir as posições vem antes do nível, e o levantador antes das outras.
  // O erro ao quadrado espalha tanto a falta quanto a sobra.
  const ROLE_WEIGHTS = [1000, 100, 100, 100, 100];

  /** Cada soma tem a média, as habilidades e depois uma contagem por posição. */
  function costOf(sums, sizes) {
    const firstRole = sums[0].length - ROLES.length;
    let cost = 0;
    for (let d = 0; d < firstRole; d++) {
      let total = 0;
      let squares = 0;
      for (let t = 0; t < sizes.length; t++) {
        const mean = sums[t][d] / sizes[t];
        total += mean;
        squares += mean * mean;
      }
      cost += (d ? SKILLS_WEIGHT / (firstRole - 1) : AVERAGE_WEIGHT) * (squares / sizes.length - (total / sizes.length) ** 2);
    }
    for (let t = 0; t < sizes.length; t++) {
      const lineup = lineupFor(sizes[t]);
      for (let i = 0; i < ROLES.length; i++) {
        cost += ROLE_WEIGHTS[i] * (sums[t][firstRole + i] - lineup[i]) ** 2;
      }
    }
    return cost;
  }

  function swapSums(a, b, x, y) {
    for (let d = 0; d < a.length; d++) {
      const diff = y[d] - x[d];
      a[d] += diff;
      b[d] -= diff;
    }
  }

  /** Parte de um sorteio aleatório e troca pares enquanto isso deixar os times mais parelhos. */
  function attempt(players, sizes, rng) {
    const pool = shuffle(players, rng);
    const teams = sizes.map((size) => pool.splice(0, size));
    const sums = teams.map((t) => t.reduce((s, p) => s.map((v, d) => v + p.vec[d]), Array(players[0].vec.length).fill(0)));
    let cost = costOf(sums, sizes);
    for (let improved = true, rounds = 0; improved && rounds < 30; rounds++) {
      improved = false;
      for (let a = 0; a < teams.length; a++) {
        for (let b = a + 1; b < teams.length; b++) {
          for (let i = 0; i < teams[a].length; i++) {
            for (let j = 0; j < teams[b].length; j++) {
              const x = teams[a][i];
              const y = teams[b][j];
              swapSums(sums[a], sums[b], x.vec, y.vec);
              const next = costOf(sums, sizes);
              if (next < cost - 1e-9) {
                cost = next;
                teams[a][i] = y;
                teams[b][j] = x;
                improved = true;
              } else {
                swapSums(sums[a], sums[b], y.vec, x.vec);
              }
            }
          }
        }
      }
    }
    return { teams, cost };
  }

  const signature = (teams) =>
    teams.map((t) => t.map(keyOf).sort().join('|')).sort().join('#');

  /**
   * names: string[]; ratingOf: (nome) => notas; previous: times atuais, para não repetir o sorteio;
   * roleOf: (nome) => uma de ROLES, ou null para quem joga em qualquer posição;
   * skills: SKILLS ou ADVANCED_SKILLS.
   * Devolve string[][] (nomes por time).
   */
  function drawTeams(names, perTeam, ratingOf, { rng = Math.random, previous = null, roleOf = () => null, skills = SKILLS } = {}) {
    const players = names.map((name) => ({ name, vec: [...vectorOf(ratingOf(name), skills), ...ROLES.map((r) => (roleOf(name) === r ? 1 : 0))] }));
    const sizes = teamSizes(players.length, perTeam);
    const tries = players.length > 40 ? 8 : 40;
    const options = Array.from({ length: tries }, () => attempt(players, sizes, rng)).map((o) => ({
      cost: o.cost,
      teams: o.teams.map((t) => t.map((p) => p.name)),
    }));
    const best = Math.min(...options.map((o) => o.cost));
    // Qualquer opção praticamente tão boa quanto a melhor pode sair, para o sorteio variar.
    let good = options.filter((o) => o.cost <= best + 0.05);
    if (previous) {
      const last = signature(previous);
      const fresh = good.filter((o) => signature(o.teams) !== last);
      if (fresh.length) good = fresh;
    }
    return good[Math.floor(rng() * good.length)].teams.map((t) => shuffle(t, rng));
  }

  function teamAverage(names, ratingOf, skills = SKILLS) {
    if (!names.length) return null;
    return names.reduce((s, n) => s + vectorOf(ratingOf(n), skills)[0], 0) / names.length;
  }

  /** Quem venceu (0 ou 1), ou null. Precisa chegar ao alvo com 2 pontos de vantagem. */
  function winner([a, b], target) {
    if (Math.max(a, b) < target || Math.abs(a - b) < 2) return null;
    return a > b ? 0 : 1;
  }

  /** Texto do WhatsApp: só nomes, nunca notas. */
  function shareText(teams) {
    return teams
      .filter((t) => t.players.length)
      .map((t) => `*${t.name}*\n${t.players.map((p, i) => `${i + 1}. ${p}`).join('\n')}`)
      .join('\n\n');
  }

  // ---------- Compartilhar grupo ----------

  // Código: "VOLEI1" + conferência de 7 letras + conteúdo em base64url. Sem separadores, para o WhatsApp não mexer.
  const GROUP_CODE = /VOLEI1([0-9a-z]{7})([\w-]+)/g;
  const GROUP_ID = /^[a-z0-9]{6,24}$/;
  const MAX_CODE = 200000;
  const MAX_GROUP_PLAYERS = 1000;

  /** Percebe código cortado ou alterado no caminho (FNV-1a). */
  function checksum(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36).padStart(7, '0');
  }

  const cleanGroupName = (name) => String(name).replace(/\s+/g, ' ').trim().slice(0, 40).trim();

  const marksOf = (r, skills) => skills.map((s) => (typeof r[s] === 'number' ? r[s] : '-')).join('');

  /**
   * Só nome do grupo, jogadores, notas, posições e o modo. "5-31" é saque 5, sem defesa, ataque 3, levantador;
   * quem tem notas do modo avançado leva mais três marcas no fim.
   */
  function encodeGroup({ id, name, ratings, advanced = false }) {
    const players = Object.values(ratings).map((r) => {
      const role = r.levantador ? 'levantador' : r.posicao;
      const extra = marksOf(r, EXTRA_SKILLS);
      return [r.nome, marksOf(r, SKILLS) + (ROLES.indexOf(role) + 1) + (extra === '---' ? '' : extra)];
    });
    const bytes = new TextEncoder().encode(JSON.stringify([id, name, players, advanced ? 1 : 0]));
    const body = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `VOLEI1${checksum(body)}${body}`;
  }

  function readGroup(body) {
    const bytes = Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const [id, rawName, players, advanced] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const name = typeof rawName === 'string' ? cleanGroupName(rawName) : '';
    if (!GROUP_ID.test(id) || !name || !Array.isArray(players) || players.length > MAX_GROUP_PLAYERS) return null;
    const entries = players.map(([rawPlayer, marks]) => {
      const nome = cleanName(rawPlayer);
      if (!nome || !/^[0-5-]{3}[0-5](?:[0-5-]{3})?$/.test(marks)) throw new Error('ficha inválida');
      const role = ROLES[marks[3] - 1] || null;
      const rating = { levantador: role === 'levantador', posicao: role === 'levantador' ? null : role, nome };
      const read = (skills, from) => skills.forEach((s, i) => { rating[s] = marks[from + i] === '-' ? null : +marks[from + i]; });
      read(SKILLS, 0);
      if (marks.length > 4) read(EXTRA_SKILLS, 4);
      return [keyOf(nome), rating];
    });
    return { id, name, advanced: advanced === 1, ratings: Object.fromEntries(entries) };
  }

  /** Acha o código no meio da mensagem ou do link. Devolve { id, name, advanced, ratings }, ou null se não houver um válido. */
  function decodeGroup(text) {
    if (text.length > MAX_CODE) return null;
    for (const [, sum, body] of text.matchAll(GROUP_CODE)) {
      if (checksum(body) !== sum) continue;
      try {
        const group = readGroup(body);
        if (group) return group;
      } catch { /* conteúdo que não é um grupo: tenta o próximo */ }
    }
    return null;
  }

  /** A ficha recebida vale, menos quando veio em branco. Quem só existe aqui continua. */
  function mergeRatings(current, received) {
    const useful = Object.entries(received)
      .filter(([key, r]) => !Object.hasOwn(current, key) || average(r, ADVANCED_SKILLS) !== null || r.levantador || r.posicao)
      .map(([key, r]) => [key, { ...(Object.hasOwn(current, key) ? current[key] : {}), ...r }]);
    return { ...current, ...Object.fromEntries(useful) };
  }

  return {
    SKILLS, ADVANCED_SKILLS, keyOf, cleanName, uniqueNames, parseList, average, levelOf,
    teamSizes, ROLES, lineupFor, rolesNeeded, drawTeams, teamAverage, winner, shareText,
    cleanGroupName, encodeGroup, decodeGroup, mergeRatings,
  };
});
