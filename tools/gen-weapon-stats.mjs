#!/usr/bin/env node
/**
 * Genera los stats reales de las armas desde la DM del juego.
 *
 * De donde salen los tres numeros, que es lo que hace que esto sea exacto y no
 * una aproximacion:
 *
 *   ataque   = initValue x curva[nivel] + ascension[maxLevel >= nivel]
 *   substat  = initValue x curva[nivel]
 *
 * Comprobado contra el juego: Amos Bow nv90 da 608.1 y 49.6 % de ATQ, que son
 * los valores que publica la wiki.
 *
 * Uso:
 *   node tools/gen-weapon-stats.mjs <_dm> <salida.json>
 *
 * La entrada `_dm` son los tres JSON de ExcelBinOutput. NO se versionan en el
 * repo: son datos del juego y pesan 1.7 MB. Se descargan a mano.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , dmDir, idmapPath, outPath] = process.argv;
if (!dmDir || !idmapPath || !outPath) {
  console.error('Uso: node tools/gen-weapon-stats.mjs <_dm> <idmap.json> <salida.json>');
  process.exit(1);
}

const leer = (name) => JSON.parse(readFileSync(join(dmDir, `${name}.json`), 'utf8'));
const armas = leer('WeaponExcelConfigData');
const curvas = leer('WeaponCurveExcelConfigData');
const promociones = leer('WeaponPromoteExcelConfigData');
/**
 * id numerico -> `AmosBow`. Sin este cruce los stats no sirven: el catalogo
 * indexa por nombre, la DM por id.
 */
const idmap = JSON.parse(readFileSync(idmapPath, 'utf8'));

/** curva[tipo][nivel] = multiplicador */
const curva = {};
for (const fila of curvas) {
  for (const info of fila.curveInfos ?? []) {
    curva[info.type] ??= {};
    curva[info.type][fila.level] = info.value;
  }
}

/**
 * Niveles de ascension por rareza. Un arma de 5* asciende a 20/40/50/60/70/80
 * y su promocion 6 desbloquea el 90. Se usa `unlockMaxLevel` de los datos y no
 * una tabla fija: asi una rareza nueva no exige tocar esto.
 */
const ascensionPorArma = new Map();
for (const p of promociones) {
  const lista = ascensionPorArma.get(p.weaponPromoteId) ?? [];
  lista.push({
    maxLevel: p.unlockMaxLevel ?? 0,
    atk: (p.addProps ?? []).find((a) => a.propType === 'FIGHT_PROP_BASE_ATTACK')?.value ?? 0,
  });
  ascensionPorArma.set(p.weaponPromoteId, lista);
}

/**
 * Estadisticas del juego a las de la plantilla.
 *
 * Se traduce aqui, no en el motor: el motor no sabe que existe un juego con
 * "FIGHT_PROP_CRITICAL_HURT", y no debe saberlo.
 */
const STAT_MAP = {
  FIGHT_PROP_BASE_ATTACK: 'atk',
  FIGHT_PROP_ATTACK_PERCENT: 'atk_',
  FIGHT_PROP_HP_PERCENT: 'hp_',
  FIGHT_PROP_DEFENSE_PERCENT: 'def_',
  FIGHT_PROP_CRITICAL: 'critRate_',
  FIGHT_PROP_CRITICAL_HURT: 'critDMG_',
  FIGHT_PROP_CHARGE_EFFICIENCY: 'enerRech_',
  FIGHT_PROP_ELEMENT_MASTERY: 'eleMas',
  FIGHT_PROP_HEAL_ADD: 'heal_',
  FIGHT_PROP_PHYSICAL_ADD_HURT: 'physical_dmg_',
};

const PCT = new Set([
  'atk_', 'hp_', 'def_', 'critRate_', 'critDMG_', 'enerRech_', 'heal_', 'physical_dmg_',
]);

const out = {};
for (const w of armas) {
  const base = (w.weaponProp ?? []).find((p) => p.propType === 'FIGHT_PROP_BASE_ATTACK');
  if (!base) continue;

  const promos = (ascensionPorArma.get(w.id) ?? []).sort((a, b) => a.maxLevel - b.maxLevel);

  /** Stats a un nivel concreto, con la ascension que ese nivel permite. */
  const aNivel = (nivel) => {
    const mult = curva[base.type]?.[nivel] ?? 1;
    let atk = base.initValue * mult;
    for (const p of promos) {
      if (p.maxLevel >= nivel) { atk += p.atk; break; }
    }
    const stats = { atk: Math.round(atk * 10) / 10 };

    for (const prop of w.weaponProp ?? []) {
      if (prop.propType === 'FIGHT_PROP_BASE_ATTACK') continue;
      const statId = STAT_MAP[prop.propType];
      if (!statId) continue;
      const m = curva[prop.type]?.[nivel] ?? 1;
      const raw = prop.initValue * m;
      stats[statId] = Math.round((PCT.has(statId) ? raw * 100 : raw) * 10) / 10;
    }
    return stats;
  };

  const nombre = idmap[String(w.id)];
  if (!nombre) continue;

  out[nombre] = {
    rarity: w.rankLevel,
    type: w.weaponType,
    /** Nivel 1 y nivel 90: los dos extremos bastan, el resto se interpola. */
    level1: aNivel(1),
    level90: aNivel(90),
  };
}

writeFileSync(outPath, `${JSON.stringify(out)}\n`, 'utf8');
const total = Object.keys(out).length;
const kb = Math.round((readFileSync(outPath).length / 1024) * 10) / 10;
console.log(`armas: ${total}`);
console.log(`salida: ${outPath} (${kb} KB)`);
