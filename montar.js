// Junta em _site só os arquivos do app, para publicar: node montar.js
const fs = require('node:fs');
const path = require('node:path');
const { check } = require('./versao.js');

const OUT = path.join(__dirname, '_site');
fs.rmSync(OUT, { recursive: true, force: true });
const files = ['sw.js', 'fontes/OFL.txt', ...check().files];
for (const f of files) fs.cpSync(path.join(__dirname, f), path.join(OUT, f));
console.log(`${files.length} arquivos em _site`);
