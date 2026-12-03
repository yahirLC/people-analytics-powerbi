// Carga los CSV de data/ en una base SQLite en memoria y ejecuta sql/analisis.sql.
// Requiere Node 22.5 o superior (módulo integrado node:sqlite).
//
// Uso:  node scripts/ejecutar_sql.mjs

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = new DatabaseSync(':memory:');

function leerCsv(ruta) {
  const texto = readFileSync(ruta, 'utf8').replace(/^﻿/, '');
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo.replace(/\r$/, '')); filas.push(fila); fila = []; campo = ''; }
    else campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

for (const archivo of readdirSync(join(RAIZ, 'data')).filter((f) => f.endsWith('.csv'))) {
  const [encabezado, ...datos] = leerCsv(join(RAIZ, 'data', archivo));
  const tabla = basename(archivo, '.csv');
  db.exec(`CREATE TABLE ${tabla} (${encabezado.map((c) => `"${c}"`).join(', ')})`);
  const insert = db.prepare(`INSERT INTO ${tabla} VALUES (${encabezado.map(() => '?').join(', ')})`);
  db.exec('BEGIN');
  for (const f of datos) {
    // vacío -> NULL; números -> número
    insert.run(...f.map((v) => (v === '' ? null : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v)));
  }
  db.exec('COMMIT');
}

const sql = readFileSync(join(RAIZ, 'sql', 'analisis.sql'), 'utf8');
const bloques = sql.split(/\n(?=-- \d+\. )/).filter((b) => /^-- \d+\./.test(b));
for (const bloque of bloques) {
  console.log('\n' + bloque.split('\n')[0]);
  console.table(db.prepare(bloque).all());
}
