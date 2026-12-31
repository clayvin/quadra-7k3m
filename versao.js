// Marca uma versão nova do app: node versao.js
// Sem isso, os celulares não percebem que algum arquivo mudou. O teste em versao.test.js avisa se faltar.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const SW = path.join(__dirname, 'sw.js');
const VERSION = /const VERSION = '([^']*)'/;

function check() {
  const sw = fs.readFileSync(SW, 'utf8');
  const files = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const hash = createHash('sha256').update(sw.replace(VERSION, ''));
  for (const f of files) hash.update(f).update(fs.readFileSync(path.join(__dirname, f)));
  return { sw, files, current: sw.match(VERSION)[1], expected: hash.digest('hex').slice(0, 10) };
}

if (require.main === module) {
  const { sw, current, expected } = check();
  if (current !== expected) fs.writeFileSync(SW, sw.replace(VERSION, `const VERSION = '${expected}'`));
  console.log(current === expected ? `Nada mudou: ${current}` : `Versão nova: ${expected}`);
}
module.exports = { check };
