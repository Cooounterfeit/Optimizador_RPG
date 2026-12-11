/**
 * Genera el fixture del GOOD que usan las pruebas de paridad.
 *
 * POR QUE EXISTE
 * --------------
 * Los specs de paridad leian `../GOOD_solicitado.json`, un archivo FUERA del repositorio que
 * solo existe en la maquina del autor. En CI no esta, `readFileSync` lanza y el job que corre
 * todos los tests falla siempre.
 *
 * QUE HACE
 * --------
 * Copia SOLO los personajes que las pruebas usan, con sus artefactos y sus armas.
 *
 * Uso:
 *   node tools/make-parity-fixture.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGEN = resolve(RAIZ, '..', 'GOOD_solicitado.json');
const DESTINO = resolve(RAIZ, 'apps', 'web', 'tests', 'fixtures', 'good.json');

/** Los personajes que los specs miden. Se amplia aqui cuando se añada una prueba de paridad. */
const PERSONAJES = ['alhaitham', 'eula', 'zhongli'];

const norm = (t) => String(t ?? '').toLowerCase().replace(/\s+/g, '');
const leer = (p) => JSON.parse(readFileSync(p, 'utf8'));

const good = leer(ORIGEN);
const quiere = new Set(PERSONAJES);

const personajes = (good.characters ?? []).filter((c) => quiere.has(norm(c.key)));
const armas = (good.weapons ?? []).filter((w) => quiere.has(norm(w.location)));
const artefactos = (good.artifacts ?? []).filter((a) => quiere.has(norm(a.location)));

const faltan = [...quiere].filter((k) => !personajes.some((c) => norm(c.key) === k));
if (faltan.length) {
  console.error(`el GOOD no tiene estos personajes: ${faltan.join(', ')}`);
  process.exit(1);
}

const salida = {
  format: good.format,
  version: good.version,
  characters: personajes,
  weapons: armas,
  artifacts: artefactos,
};

mkdirSync(dirname(DESTINO), { recursive: true });
writeFileSync(DESTINO, `${JSON.stringify(salida, null, 2)}\n`, 'utf8');

const kb = (p) => `${(readFileSync(p).length / 1024).toFixed(1)} KB`;
console.log(`origen : ${ORIGEN} (${kb(ORIGEN)})`);
console.log(`destino: ${DESTINO} (${kb(DESTINO)})`);
console.log(`personajes ${personajes.length}: ${personajes.map((c) => c.key).join(', ')}`);
console.log(`armas ${armas.length}, artefactos ${artefactos.length}`);
