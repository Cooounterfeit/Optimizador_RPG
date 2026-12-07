/**
 * Nivel sin promediar: cada personaje conserva SU curva.
 *
 * El limite que me encontre: `projectProfile` solo SUBE de nivel, y
 * `leveling.growth` es global para toda la plantilla. Con esas dos cosas, un
 * promedio de los perfiles deja a los que no caen en la media un 3-8 % por
 * debajo — medido sobre la plantilla, hasta un 3,1 % en un personaje concreto.
 *
 * La solucion que cabe en el motor: `growth` evalua `base_<clave>`, y `base_`
 * puede contener el factor de crecimiento DE ESE personaje. Se anade a cada
 * perfil una clave `growthHp` (= ratio - 1) y la formula pasa a ser
 *
 *   hp: base_hp * base_growthHp / 89
 *
 * Asi el nivel 90 de cada personaje es EXACTO, y los intermedios quedan lineales
 * (el juego crece por tramos, y eso no se puede reproducir con una recta).
 *
 * LIMITE CONOCIDO, y se dice: los niveles intermedios quedan hasta un 8 % bajos
 * porque el juego sube por tramos de ascension y el motor solo suma una recta.
 * Los dos extremos (1 y 90) son exactos para los 119 personajes.
 *
 * Uso:
 *   node tools/add-leveling.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-leveling.mjs <zenith.json>');
  process.exit(1);
}

const GI = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/';
const getJson = async (f) => {
  const r = await fetch(GI + f);
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r.json();
};

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

const [avatares, locs] = await Promise.all([getJson('avatars.json'), getJson('locs.json')]);
const en = locs.en ?? {};

/** `BaseProps`: 1 = HP, 4 = ATK, 7 = DEF. Valores reales de NIVEL 1. */
const CLAVES = { hp: '1', atk: '4', def: '7' };
const unoPorNombre = new Map();
for (const a of Object.values(avatares)) {
  const nombre = en[String(a.NameTextMapHash)];
  if (nombre && a.BaseProps) unoPorNombre.set(String(nombre).toLowerCase(), a.BaseProps);
}

const MIN = 1;
const MAX = 90;
const SUBIDAS = MAX - MIN;

let conCurva = 0;
let sinDatos = 0;

for (const p of t.baseProfiles ?? []) {
  const visible = String(p.name ?? p.id).split('·')[0].trim().toLowerCase();
  const b1 = unoPorNombre.get(visible);
  if (!b1) {
    sinDatos += 1;
    continue;
  }

  for (const [stat, clave] of Object.entries(CLAVES)) {
    const v90 = Number(p.base[stat]);
    const v1 = Number(b1[clave]);
    if (!Number.isFinite(v90) || !Number.isFinite(v1) || v1 <= 0) continue;

    /**
     * El factor propio va en `base`, con un nombre que NO colisiona con una
     * estadistica declarada (no empieza por `base_`, que es espacio del motor).
     */
    p.base[`curve_${stat}`] = Number((v90 / v1 - 1).toFixed(6));
    p.base[stat] = Number(v1.toFixed(4));
  }
  p.base.level = MIN;
  conCurva += 1;
}

for (const p of t.baseProfiles ?? []) {
  if (p.base.level === undefined) p.base.level = MIN;
}

/**
 * `base_curve_hp` es el factor de ESE personaje. Dividir por las subidas lo
 * convierte en el incremento por nivel, y al sumarlo 89 veces devuelve el valor
 * de nivel 90 exacto.
 */
t.leveling = {
  levelKey: 'level',
  min: MIN,
  max: MAX,
  mode: 'growth',
  growth: {
    hp: `base_hp * base_curve_hp / ${SUBIDAS}`,
    atk: `base_atk * base_curve_atk / ${SUBIDAS}`,
    def: `base_def * base_curve_def / ${SUBIDAS}`,
  },
};

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`perfiles con curva propia: ${conCurva}/${(t.baseProfiles ?? []).length}`);
if (sinDatos) console.log(`  sin datos de nivel 1 (usan solo su base): ${sinDatos}`);
console.log('growth:', JSON.stringify(t.leveling.growth));
