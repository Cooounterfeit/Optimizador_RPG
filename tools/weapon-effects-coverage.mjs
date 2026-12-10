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
 * Los numeros con su CLAUSULA, del texto de refinamiento r1.
 *
 * El dataset escribe `HP is increased by <color=#99FFFFFF>16%</color>`. La etiqueta recortada
 * («last N words») parte palabras y produce basura («creasing», «ntal skill»), asi que lo que se
 * guarda es la oracion entera donde cae el numero: es ahi donde el mapa de sinonimos tiene que
 * mirar, igual que lo hara el parser de verdad.
 */
function efectosDelTexto(texto) {
  const limpio = String(texto ?? '').replace(/<[^>]+>/g, '');
  const salida = [];
  for (const clausula of limpio.split(/(?<=[.;])\s+|\n+/)) {
    const re = /([\d.]+)\s*%/g;
    let m;
    let desde = 0;
    while ((m = re.exec(clausula))) {
      /**
       * La etiqueta es SOLO lo que hay entre el porcentaje anterior y este.
       *
       * Con la clausula entera, «Increases CRIT Rate by 8 % and increases Normal ATK SPD by
       * 12 %» mapeaba los dos numeros a critRate_ y el 12 % de velocidad se colaba como critico.
       * Con la etiqueta local, cada numero lleva su propia redaccion.
       */
      const etiqueta = clausula
        .slice(desde, m.index)
        .replace(/^[^A-Za-z]+/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      salida.push({ etiqueta, clausula: clausula.trim(), valor: Number(m[1]) });
      /**
       * La palabra clave puede ir DETRAS del numero: «has a 40 % chance», «dealing 80 % of ATK
       * as DMG». Por eso se guarda tambien una ventana corta alrededor, sin cruzar al porcentaje
       * anterior para no volver a mezclar dos efectos.
       */
      salida[salida.length - 1].ventana = clausula
        .slice(Math.max(desde, m.index - 90), Math.min(clausula.length, m.index + 45))
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      desde = re.lastIndex;
    }
  }
  return salida;
}

/** El mapa de sinonimos, si existe. Se aplica en orden: gana la primera regla. */
let mapa = [];
try {
  mapa = JSON.parse(readFileSync(resolve(RAIZ, 'tools', 'weapon-label-map.json'), 'utf8')).rules ?? [];
} catch {
  mapa = [];
}

function statDe(e) {
  /** Si la etiqueta local es solo un numero («12%/24%»), la ventana sigue teniendo la redaccion. */
  const texto = e.ventana || e.clausula;
  for (const r of mapa) {
    if (new RegExp(r.match, r.flags ?? 'i').test(texto)) return r;
  }
  return null;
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

/**
 * COBERTURA DEL MAPA.
 *
 * Se aplica el mapa a TODAS las armas, incluidas las 92 sin traducir: es la prueba de que el
 * parser del 3.3 puede resolverlas sin una lista por arma. Lo que queda sin regla se imprime
 * literal, porque es lo unico que hay que añadir la proxima vez.
 */
const evalMapa = { stat: 0, skip: 0, sin: 0 };
const sinRegla = new Map();
for (const w of armasCatalogo) {
  const f = porNombre.get(norm(w.name));
  if (!f) continue;
  for (const e of efectosDelTexto(f.refinements?.r1?.description ?? '')) {
    const r = statDe(e);
    if (process.argv.includes('--mapped')) {
      const destino = !r ? 'SIN REGLA' : r.skip ? 'descartar' : (r.statIds ?? []).join('+');
      console.log(`${w.name} | ${e.valor}% | ${destino} | ${e.etiqueta.slice(0, 70)}`);
    }
    if (!r) {
      evalMapa.sin += 1;
      sinRegla.set(e.etiqueta || e.clausula, (sinRegla.get(e.etiqueta || e.clausula) ?? 0) + 1);
    } else if (r.skip) evalMapa.skip += 1;
    else evalMapa.stat += 1;
  }
}
const totalEval = evalMapa.stat + evalMapa.skip + evalMapa.sin;
console.log('');
console.log(`mapa etiqueta -> statId (${mapa.length} reglas)`);
console.log(`  resueltos a stat : ${evalMapa.stat}  (${pct(evalMapa.stat, totalEval)})`);
console.log(`  descartados      : ${evalMapa.skip}  (${pct(evalMapa.skip, totalEval)})`);
console.log(`  sin regla        : ${evalMapa.sin}  (${pct(evalMapa.sin, totalEval)})`);
if (evalMapa.sin) {
  console.log('  sin regla, literal:');
  for (const [c, n] of [...sinRegla].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
    console.log(`    ${String(n).padStart(3)}  ${c.slice(0, 110)}`);
  }
}

if (process.argv.includes('--labels')) {
  console.log('');
  console.log(`TODAS LAS ETIQUETAS (${etiquetas.size})`);
  for (const [e, n] of [...etiquetas].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`${String(n).padStart(4)}  ${e}`);
  }
}

if (lista) {
  console.log('\nDISCREPANCIAS');
  for (const h of huecos) {
    console.log(`${h.arma}  texto=${h.texto} catalogo=${h.catalogo}  tiene=[${h.capturado}]`);
    for (const f of h.faltan) console.log(`    ? ${f}`);
  }
}

/**
 * CIERRE DE LAS 253.
 *
 * Las 108 armas sin pasiva declarada: o no tienen efecto en el texto, o las estamos
 * perdiendo enteras. Se separa lo uno de lo otro por el texto del dataset, no por el nombre.
 */
const sinPasiva = armasCatalogo.filter((w) => (w.passives ?? []).length === 0);
const sinPasivaConTexto = sinPasiva.filter((w) => {
  const f = porNombre.get(norm(w.name));
  return efectosDelTexto(f?.refinements?.r1?.description ?? '').length > 0;
});

console.log('');
console.log(`sin pasiva declarada            : ${sinPasiva.length}`);
console.log(`  de ellas, con % en el texto   : ${sinPasivaConTexto.length}`);
if (lista) {
  for (const w of sinPasivaConTexto) {
    const f = porNombre.get(norm(w.name));
    console.log(`  ! ${w.name}: ${JSON.stringify(efectosDelTexto(f?.refinements?.r1?.description ?? ''))}`);
  }
}

/**
 * `weapon-passives.json` es el fichero intermedio que la app leia. Si el catalogo ya trae
 * lo mismo, sobra; si trae menos, hay dos fuentes y una miente.
 */
let wp;
try {
  wp = leer('weapon-passives.json');
} catch {
  console.log('\nweapon-passives.json: no esta');
}
if (wp) {
  const bloque = wp.entries ?? wp.armas ?? wp;
  const claves = Object.keys(bloque ?? {});
  const norm2 = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const catalogoPorClave = new Map(armasCatalogo.map((w) => [norm2(w.key ?? w.name), (w.passives ?? []).length]));
  let iguales = 0;
  let distintos = 0;
  const diff = [];
  for (const k of claves) {
    const enWp = (bloque[k]?.bonuses ?? bloque[k] ?? []).length;
    const enCat = catalogoPorClave.get(norm2(k)) ?? 0;
    if (enWp === enCat) iguales += 1;
    else {
      distintos += 1;
      diff.push(`${k}: weapon-passives=${enWp} catalogo=${enCat}`);
    }
  }
  console.log('');
  console.log(`weapon-passives.json            : ${claves.length} armas`);
  console.log(`  coincide con el catalogo      : ${iguales}`);
  console.log(`  discrepa                      : ${distintos}`);
  for (const d of diff.slice(0, 20)) console.log(`  ~ ${d}`);
}
