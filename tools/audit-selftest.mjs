#!/usr/bin/env node
/**
 * Prueba NEGATIVA del auditor.
 *
 * Un auditor que no falla con datos rotos es peor que no tener auditor: da
 * apariencia de rigor. Este test le da datos sanos y datos rotos y comprueba
 * que distingue unos de otros.
 *
 * Uso:  node tools/audit-selftest.mjs
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = mkdtempSync(join(tmpdir(), 'aud-neg-'));
const datos = join(raiz, 'genshin');
mkdirSync(datos, { recursive: true });

const escribir = (f, obj) => writeFileSync(join(datos, f), JSON.stringify(obj), 'utf8');

/** Dataset SANO: todo cuadra, el auditor no debe dar FALLOS. */
const sano = () => {
  escribir('characters.json', {
    source: { name: 'test' }, generatedAt: '2026-01-01', count: 2,
    entries: [
      { id: 1, name: 'Alpha', base: { hp: 1000, sel_pyro: 1, curve_hp: 11.8 } },
      { id: 2, name: 'Beta', base: { hp: 900, sel_pyro: 0, curve_hp: 10.9 } },
    ],
  });
  escribir('talents.json', {
    source: { name: 'test' }, count: 1,
    entries: [{ id: 1, name: 'Alpha', abilities: { normal: { params: [{ values: new Array(15).fill(1) }] } } }],
  });
  escribir('constellations.json', {
    source: { name: 'test' }, count: 1,
    entries: [{ id: 1, name: 'Alpha', levels: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`c${n}`, { name: 'x' }])) }],
  });
  escribir('codex.en.json', { version: 'x', profiles: { Alpha: { entries: [] }, Beta: { entries: [] } }, items: {}, sets: {} });
  escribir('weapons.json', { source: { name: 'test' }, count: 1, entries: [{ id: 10, name: 'Sword A' }] });
  escribir('artifacts.json', { source: { name: 'test' }, count: 1, entries: [{ id: 20, name: 'Set A', bonuses: { two: 'ATK', four: 'ATK' } }] });
  escribir('catalog.json', {
    kind: 'inventory',
    entries: [{ key: 'Sword A', name: 'Sword A', type: 'weapon', stats: { weaponAtk: { base: 40 } }, passives: [{ statId: 'atk_', values: [1, 2, 3, 4, 5] }] }],
    curves: {},
  });
  escribir('weapon-passives.json', { about: { source: 'go' }, count: 1, rules: 1, entries: { 'Sword A': [{ statId: 'atk_', values: [1, 2, 3, 4, 5] }] } });
  escribir('profile.json', {
    about: {}, source: { name: 'test' },
    fetch: { characters: 'x', weapons: 'x', artifacts: 'x' },
    map: { characters: { name: 'name' }, weapons: { name: 'name' }, artifacts: { name: 'name' } },
  });
};

/** Plantilla coherente con el dataset sano. */
const plantilla = {
  zenith: 1,
  template: {
    gameId: 'test', name: 'Test',
    stats: [{ id: 'hp', name: 'HP', unit: 'flat' }],
    slots: [{ id: 'weapon', name: 'Weapon' }],
    sets: [{ id: 'setA', name: 'Set A', tiers: [] }],
    derived: [],
    objectives: [{ id: 'maxHp', name: 'Max HP', formula: 'hp + base_hp * base_curve_hp + base_sel_pyro' }],
    baseProfiles: [{ id: 'Alpha', name: 'Alpha', base: { hp: 1000, sel_pyro: 1, curve_hp: 11.8 } }],
    constrainableStats: [],
    leveling: { min: 1, max: 90, mode: 'growth', growth: {} },
    extensions: { inventory: { kind: 'inventory', catalogUrl: 'x.json', catalogSha256: 'abc' } },
    datasets: { characters: { kind: 'characters', url: 'x', version: '1', sha256: 'abc' } },
  },
  items: [],
};
const plantillaPath = join(raiz, 'plantilla.zenith.json');
writeFileSync(plantillaPath, JSON.stringify(plantilla), 'utf8');

const correr = () => {
  try {
    /**
     * `AUDIT_SKIP_DOCS=1`: el bloque de documentos lee los .md REALES del
     * proyecto, no los del dataset temporal. Sin esto, el caso "sano" fallaria
     * por defectos de los documentos, que no tienen que ver con lo que se prueba.
     */
    const salida = execFileSync('node', [join(aqui, 'audit.mjs'), datos, plantillaPath], {
      encoding: 'utf8',
      env: { ...process.env, AUDIT_SKIP_DOCS: '1', AUDIT_SKIP_TOOLS: '1' },
    });
    return { salida, code: 0 };
  } catch (e) {
    return { salida: e.stdout ?? '', code: e.status ?? 1 };
  }
};

let fallosTest = 0;
const esperar = (nombre, esperado, debeEstar) => {
  const { salida } = correr();
  const tiene = salida.includes(esperado);
  const ok = tiene === debeEstar;
  if (!ok) fallosTest++;
  console.log(`  ${ok ? 'OK ' : 'MAL'} ${nombre.padEnd(50)} ${esperado} ${debeEstar ? 'debe salir' : 'no debe salir'} -> ${tiene ? 'sale' : 'no sale'}`);
  return salida;
};

console.log('=== A. dataset sano: exit 0 y SIN FALLOS ===');
sano();
const { salida: limpia, code } = correr();
const hayFallos = /FALLOS \(/.test(limpia);
const diceSinFallos = limpia.includes('SIN FALLOS');
if (hayFallos || code !== 0 || !diceSinFallos) {
  fallosTest++;
  console.log(`  MAL exit=${code} hayFallos=${hayFallos} diceSinFallos=${diceSinFallos}`);
  console.log(limpia.split('='.repeat(20)).pop());
} else {
  console.log(`  OK  exit=${code}, SIN FALLOS, ${/AVISOS \((\d+)\)/.exec(limpia)?.[1] ?? 0} avisos`);
}

console.log('\n=== B. duplicado de arma ===');
sano();
escribir('weapons.json', { source: { name: 't' }, count: 2, entries: [{ id: 10, name: 'Sword A' }, { id: 11, name: 'Sword A' }] });
esperar('detecta duplicado', 'AUD-DUP-01', true);

console.log('\n=== C. variable ausente en TODAS las entradas ===');
sano();
escribir('characters.json', {
  source: { name: 't' }, count: 2,
  entries: [{ id: 1, name: 'Alpha', base: { hp: 1000, curve_hp: 11.8 } }, { id: 2, name: 'Beta', base: { hp: 900, curve_hp: 10.9 } }],
});
esperar('detecta sel_pyro ausente', 'AUD-VAR-01', true);

console.log('\n=== C2. variable ausente en UNA sola entrada (falso negativo) ===');
sano();
escribir('characters.json', {
  source: { name: 't' }, count: 2,
  entries: [
    { id: 1, name: 'Alpha', base: { hp: 1000, sel_pyro: 1, curve_hp: 11.8 } },
    { id: 2, name: 'Beta', base: { hp: 900, curve_hp: 10.9 } },
  ],
});
esperar('detecta sel_pyro parcial (1 de 2)', 'AUD-VAR-03', true);

console.log('\n=== C3. variable de ELEMENTO parcial: la ausencia vale 0 ===');
sano();
escribir('characters.json', {
  source: { name: 't' }, count: 2,
  entries: [
    { id: 1, name: 'Alpha', base: { hp: 1000, sel_pyro: 1, curve_hp: 11.8, pyro_dmg_: 28.8 } },
    { id: 2, name: 'Beta', base: { hp: 900, sel_pyro: 0, curve_hp: 10.9 } },
  ],
});
/**
 * Excepcion CERRADA del auditor: las 8 variables `*_dmg_` pueden faltar en parte de
 * los perfiles porque un personaje de otro elemento vale 0. C2 fija que el resto
 * (`sel_pyro`) sigue siendo fallo; este caso fija que la excepcion aplica.
 */
writeFileSync(plantillaPath, JSON.stringify({
  ...plantilla,
  template: {
    ...plantilla.template,
    objectives: [{ id: 'maxHp', name: 'Max HP', formula: 'hp + base_hp * base_curve_hp + base_sel_pyro + base_pyro_dmg_' }],
  },
}), 'utf8');
esperar('no acusa pyro_dmg_ parcial', 'AUD-VAR-03', false);
writeFileSync(plantillaPath, JSON.stringify(plantilla), 'utf8');

console.log('\n=== D. variable no numerica ===');
sano();
escribir('characters.json', {
  source: { name: 't' }, count: 1,
  entries: [{ id: 1, name: 'Alpha', base: { hp: 1000, sel_pyro: 1, curve_hp: 'GROW_X' } }],
});
esperar('detecta curve_hp como string', 'AUD-VAR-02', true);

console.log('\n=== E. catalogo sin sha256 ===');
sano();
writeFileSync(plantillaPath, JSON.stringify({ ...plantilla, template: { ...plantilla.template, extensions: { inventory: { kind: 'inventory', catalogUrl: 'x.json' } } } }), 'utf8');
esperar('detecta catalogUrl sin hash', 'AUD-URL-02', true);
writeFileSync(plantillaPath, JSON.stringify(plantilla), 'utf8');

console.log('\n=== F. falta un archivo ===');
sano();
rmSync(join(datos, 'talents.json'));
esperar('detecta archivo ausente', 'AUD-DATA-01', true);

console.log('\n=== G. conflicto de pasivas ===');
sano();
escribir('catalog.json', {
  kind: 'inventory', curves: {},
  entries: [
    { key: 'Sword A', name: 'Sword A', type: 'weapon', stats: { weaponAtk: { base: 40 } }, passives: [{ statId: 'x', values: [1] }] },
    { key: 'Sword B', name: 'Sword B', type: 'weapon', stats: { weaponAtk: { base: 40 } }, passives: [{ statId: 'x', values: [1] }] },
  ],
});
esperar('detecta 2 pasivas vs 1', 'AUD-CROSS-02', true);

console.log('\n=== H. clave del perfil sin leer ===');
sano();
escribir('profile.json', {
  about: {}, source: { name: 't' },
  fetch: { characters: 'x', weapons: 'x', artifacts: 'x' },
  map: { characters: { name: 'name', claveInventada: 1 }, weapons: { name: 'name' }, artifacts: { name: 'name' } },
});
esperar('detecta clave no leida', 'AUD-PROF-01', true);

rmSync(raiz, { recursive: true, force: true });

console.log(`\n=== ${fallosTest === 0 ? 'TODO OK: el auditor distingue sano de roto' : fallosTest + ' FALLOS EN EL AUDITOR'} ===`);
process.exit(fallosTest ? 1 : 0);
