const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { check } = require('./versao.js');

test('a versão do sw.js está em dia (se falhar, rode: node versao.js)', () => {
  const { current, expected } = check();
  assert.equal(current, expected);
});

test('tudo o que a página usa funciona sem internet', () => {
  const { files } = check();
  const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  const used = [
    ...[...read('index.html').matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="(?!data:)([^"]+)"/g)].map((m) => m[1]),
    ...[...read('styles.css').matchAll(/url\(["']?([^"')]+)/g)].map((m) => m[1]),
    ...JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src),
  ];
  assert.ok(used.length >= 8);
  for (const f of used) assert.ok(files.includes(f), `${f} não está na lista do sw.js`);
});
