/**
 * Sesion 5: cuanto de la pasiva de un arma se esta perdiendo.
 *
 * POR QUE ESTE SCRIPT
 * -------------------
 * El diagnostico de Neuvillette dejo un 7 % de HP y un 42 % frente a 14 % de dano cargado. Antes
 * de tocar nada hay que medir el hueco sobre las 253 armas: cuantos efectos declara el texto de
 * refinamiento del dataset y cuantos entran en el catalogo.
 *
 * No modifica nada. Imprime recuentos y la lista de lo que falta, con el texto literal, para que
 * cada caso se pueda revisar por nombre (error 62: una cifra no es una lista).
 *
 * Uso:
 *   node tools/weapon-effects-coverage.mjs            # resumen
 *   node tools/weapon-effects-coverage.mjs --list     # todas las discrepancias, una por linea
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const RAIZ = resolve(import.meta.dirname, '..');
const DATOS = resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets', 'genshin');
const leer = (f) => JSON.parse(readFileSync(resolve(DATOS, f), 'utf8'));

const catalogo = leer('catalog.json');
const armas = leer('weapons.json');
const armasCatalogo = catalogo.entries.filter((e) => e.type === 'weapon');

const lista = process.argv.includes('--list');
const norm = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** `weapons.json` es el catalogo completo; el de la app trae las pasivas ya interpretadas. */
const porNombre = new Map();
for (const a of armas.entries ?? armas) porNombre.set(norm(a.name), a);

const conPasivas = armasCatalogo.filter((w) => (w.passives ?? []).length > 0);

/**
 * Los numeros con su etiqueta, del texto de refinamiento r1.
 *
 * El dataset escribe `HP is increased by <color=#99FFFFFF>16%</color>`. Se queda la etiqueta
 * (las palabras anteriores al numero) porque es lo que hay que mapear a un `statId`.
 */
function efectosDelTexto(texto) {
  const limpio = String(texto ?? '').replace(/<[^>]+>/g, '');
  const salida = [];
  const re = /([A-Za-z][A-Za-z\s'/-]{2,60}?)\s*(?:by|to|of)?\s*([\d.]+)\s*%/g;
  let m;
  while ((m = re.exec(limpio))) {
    const etiqueta = m[1].trim().toLowerCase().replace(/\s+/g, ' ');
    salida.push({ etiqueta, valor: Number(m[2]) });
  }
  return salida;
}

let sinEntrada = 0;
let conHueco = 0;
let efectosTexto = 0;
let efectosCatalogo = 0;
const huecos = [];
const etiquetas = new Map();

for (const w of conPasivas) {
  const fuente = porNombre.get(norm(w.name));
  if (!fuente) {
    sinEntrada += 1;
    continue;
  }
  const texto = fuente.refinements?.r1?.description ?? '';
  const delTexto = efectosDelTexto(texto);
  const enCatalogo = w.passives ?? [];

  efectosTexto += delTexto.length;
  efectosCatalogo += enCatalogo.length;

  for (const e of delTexto) etiquetas.set(e.etiqueta, (etiquetas.get(e.etiqueta) ?? 0) + 1);

  if (delTexto.length > enCatalogo.length) {
    conHueco += 1;
    huecos.push({
      arma: w.name,
      texto: delTexto.length,
      catalogo: enCatalogo.length,
      capturado: enCatalogo.map((p) => `${p.statId}=${(p.values ?? [p.value])[0]}`).join(' '),
      faltan: delTexto.map((e) => `${e.etiqueta}=${e.valor}`),
    });
  }
}

const pct = (a, b) => `${((a / Math.max(b, 1)) * 100).toFixed(1)} %`;

console.log(`armas en weapons.json          : ${(armas.entries ?? armas).length}`);
console.log(`armas en el catalogo            : ${armasCatalogo.length}`);
console.log(`con pasiva declarada            : ${conPasivas.length}`);
console.log(`sin entrada en weapons.json     : ${sinEntrada}`);
console.log('');
console.log(`efectos numericos en el texto   : ${efectosTexto}`);
console.log(`efectos numericos en el catalogo: ${efectosCatalogo}  (${pct(efectosCatalogo, efectosTexto)} del texto)`);
console.log(`armas con menos catalogo que texto: ${conHueco}`);
console.log('');
console.log('etiquetas del texto, por frecuencia:');
for (const [e, n] of [...etiquetas].sort((a, b) => b[1] - a[1]).slice(0, 30)) {
  console.log(`  ${String(n).padStart(4)}  ${e}`);
}

if (lista) {
  console.log('\nDISCREPANCIAS');
  for (const h of huecos) {
    console.log(`${h.arma}  texto=${h.texto} catalogo=${h.catalogo}  tiene=[${h.capturado}]`);
    for (const f of h.faltan) console.log(`    ? ${f}`);
  }
}
