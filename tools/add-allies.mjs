#!/usr/bin/env node
/**
 * Anade aliados de ejemplo a la plantilla de Genshin.
 *
 * Sin aliados declarados el panel de equipo no aparece, y no se puede comprobar
 * que funcione. Estos son reales del juego, con sus buffs mas conocidos:
 *
 *   Zhongli   -> escudo, que absorbe dano (no lo modelamos: es defensa, no dano)
 *   Bennett   -> +ATQ plano al equipo, segun el ATK base de Bennett
 *   Kazuha    -> +maestria al equipo y reduccion de RES del enemigo
 *   Mona      -> +bono de dano (Omen)
 *
 * Se declaran los que aportan DANO, que es lo que el optimizador puede medir.
 * Un escudo no cambia el dano: entra como valor de contexto del enemigo o no
 * entra, y fingirlo seria inventar.
 *
 * Uso:
 *   node tools/add-allies.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-allies.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

/**
 * Equipo de tres, como el juego.
 */
t.team = { maxSize: 3, stacking: 'max' };

/**
 * Los aliados y lo que aportan.
 *
 * Las formulas se evaluan sobre la build FIJA del aliado, asi que pueden usar
 * sus derivados (`totalAtk`, `eleMas`...). Los numeros son los del juego a
 * talento 10 y refinamiento 1; el Maestro los ajusta si su caso es otro.
 */
const ALIADOS = [
  {
    profileId: 'Bennett',
    buffs: [
      {
        id: 'bennett_atk',
        label: 'ATK bonus (Bennett burst)',
        target: 'team',
        // 56 % del ATK base de Bennett a talento 10, con tope de 674.
        formula: 'min(0.56 * base_atk, 674)',
        stack: 'max',
      },
    ],
  },
  {
    profileId: 'Mona',
    buffs: [
      {
        id: 'mona_dmg',
        label: 'DMG bonus (Mona omen)',
        target: 'team',
        // 60 % de bono de dano durante la burbuja.
        formula: '60',
        stack: 'max',
      },
    ],
  },
  {
    profileId: 'Xiangling',
    buffs: [
      {
        id: 'xiangling_res',
        label: 'Pyro RES shred (Xiangling C1)',
        target: 'others',
        // 15 % de reduccion de resistencia Pyro; se modela como bono de dano
        // equivalente mientras el objetivo no tenga un eje de RES propio.
        formula: '15',
        stack: 'max',
      },
    ],
  },
];

const perfiles = new Set(t.baseProfiles.map((p) => p.id));
const validos = ALIADOS.filter((a) => {
  if (perfiles.has(a.profileId)) return true;
  console.warn(`AVISO: no hay perfil "${a.profileId}"; se omite.`);
  return false;
});

t.allies = validos;

/**
 * Las variables de equipo se declaran en el contexto.
 *
 * `teamContext` tambien las declara al vuelo, pero hacerlo aqui permite que un
 * objetivo las use aunque el jugador no lleve a nadie: la formula compila y
 * vale 0.
 */
t.context ??= { values: {}, conditionals: {} };
t.context.values ??= {};
for (const a of validos) {
  for (const b of a.buffs) {
    /**
     * El prefijo depende del DESTINO, no del aliado: un buff `others` se expone
     * como `ctx_party_others_*` y uno `team` como `ctx_party_all_*`. Declarar
     * todos como `all` deja la formula del `others` sin variable.
     */
    const prefijo = b.target === 'others' ? 'party_others_' : 'party_all_';
    const id = `${prefijo}${b.id}`;
    if (!t.context.values[id]) {
      t.context.values[id] = { label: b.label, default: 0 };
    }
  }
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
console.log(`aliados declarados: ${validos.length}`);
for (const a of validos) console.log(`  ${a.profileId}: ${a.buffs.map((b) => b.id).join(', ')}`);
