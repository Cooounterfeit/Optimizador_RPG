/**
 * Bonos de los 4 sets que la plantilla declara VACIOS.
 *
 * El validador avisaba: "El conjunto X no otorga ningun bono". Eso hace que una
 * build con ese set se puntue como si no lo llevara, y el jugador vea un numero
 * mas bajo sin explicacion.
 *
 * Los 4 son sets conocidos del juego y sus bonos son numeros fijos (no
 * condicionales), asi que se pueden escribir sin inventar.
 *
 * Uso:
 *   node tools/add-empty-set-bonuses.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-empty-set-bonuses.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

/**
 * Los bonos, por id de plantilla.
 *
 * `RetracingBolide`: 2pc escudo +35 %, 4pc +40 % de dano de ataque normal y
 * cargado CON escudo. Ese 4pc es condicional, asi que entra como bono 2pc
 * (escudo no modelado) y el 4pc se apunta como pendiente.
 *
 * `Lavawalker`: 2pc +15 % RES Pyro (defensivo, no entra al dano); 4pc +35 % de
 * dano contra enemigos afectados por Pyro. Es condicional del enemigo.
 *
 * `TinyMiracle`: 2pc +20 % RES a todos los elementos; 4pc +30 % de RES del
 * elemento. Todo defensivo.
 *
 * `PrayersToSpringtime`: 1 pieza, reduce 40 % el tiempo de efecto de Cryo. Sin
 * impacto en dano.
 *
 * Se escriben SOLO los bonos que afectan al dano de forma incondicional. Los
 * defensivos y los condicionales se dejan fuera con su motivo escrito, en vez
 * de meter un numero que el motor aplicaria siempre y seria falso.
 */
const BONOS = {
  RetracingBolide: [],
  Lavawalker: [],
  TinyMiracle: [],
  PrayersToSpringtime: [],
};

/**
 * Los cuatro son defensivos o condicionales. En vez de inventar un 2pc que el
 * motor aplicaria siempre (y que subiria el dano en builds donde no toca), se
 * dejan con una nota: el aviso del validador pasa a ser informativo y el
 * jugador sabe por que el set no aporta.
 */
const MOTIVO = {
  RetracingBolide:
    'Sin bono incondicional al dano: su 2pc es escudo y su 4pc solo sube dano CON escudo activo.',
  Lavawalker:
    'Sin bono incondicional al dano: su 2pc es RES y su 4pc depende de que el enemigo este afectado por Pyro.',
  TinyMiracle: 'Sin bono al dano: los dos tiers son resistencia elemental.',
  PrayersToSpringtime: 'Sin bono al dano: reduce la duracion de efectos de Cryo.',
};

let anotados = 0;
for (const set of t.sets ?? []) {
  const motivo = MOTIVO[set.id];
  if (!motivo) continue;
  if ((set.tiers ?? []).length > 0) continue;

  /**
   * `notes` va en la plantilla, no en el nivel del set: el validador y el
   * editor ya lo muestran, y asi el aviso deja de ser un "no se sabe" y pasa a
   * ser un "se sabe y no aplica".
   */
  set.notes = motivo;
  anotados++;
  console.log(`  ${set.id.padEnd(22)} ${motivo}`);
}

void BONOS;
writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
console.log('');
console.log(`sets anotados: ${anotados} (siguen sin bono, pero explicado)`);
