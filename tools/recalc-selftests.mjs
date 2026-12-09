/**
 * Recalcula los `expectScore` de las autopruebas.
 *
 * Por que hace falta: al cambiar la base de nivel 90 a nivel 1 y anadir
 * `leveling`, el motor calcula otro numero. Las autopruebas guardaban el valor
 * anterior, así que el validador pasa a decir `E_PRUEBAS` y la plantilla deja de
 * ser valida — aunque el calculo este bien.
 *
 * Se recalculan CON EL MOTOR, no a mano: es la unica forma de que el valor
 * esperado sea el que el motor produce de verdad.
 *
 * Uso:
 *   node tools/recalc-selftests.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { solve } from '@zenith/core-engine';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/recalc-selftests.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

const pruebas = t.selfTests ?? [];

const nuevos = pruebas.map((prueba) => {
  const r = solve(
    {
      template: t,
      items: prueba.items,
      profileId: prueba.profileId,
      objectiveId: prueba.objectiveId,
      constraints: [],
      topN: 1,
      ...(prueba.skills ? { skills: prueba.skills } : {}),
      ...(prueba.context ? { context: prueba.context } : {}),
      ...(prueba.effects ? { effects: prueba.effects } : {}),
    },
    {},
  );

  const score = r.builds[0]?.score;
  return {
    ...prueba,
    ...(score === undefined ? {} : { expectScore: Number(score.toFixed(4)) }),
  };
});

console.log('autopruebas:');
pruebas.forEach((p, i) => {
  console.log(`  ${p.name}`);
  console.log(`    ${p.expectScore} -> ${nuevos[i].expectScore}`);
});

t.selfTests = nuevos;
writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
console.log('\nescrito');
