import { readFileSync, writeFileSync } from 'node:fs';

/**
 * Regenera el fixture `gacha.zenith.json` como COPIA de la plantilla activa.
 *
 * POR QUE
 * -------
 * Era una copia congelada de 12.139 lineas de una version vieja, y conservaba
 * todo el defecto que se ha ido borrando: `hitChargedBloom`, `hitChargedFull`,
 * `furinaSalon`, `bennettBurst`, `charged_mult` con 230.4, `bloom_mult` con
 * 391.68, `party_all_bennett_atk`... Es decir: los datos de Ganyu, Furina y
 * Bennett seguian vivos en el repo, escondidos en un fichero que un test carga.
 *
 * Y el test decia "symlink a la plantilla de un juego completo: 19 objetivos"
 * cuando ya eran 16 y no era un symlink.
 *
 * Copiar la plantilla real hace que el test valide LO QUE SE PUBLICA. Si el
 * fixture vuelve a desincronizarse, es que alguien edito uno y no el otro, y eso
 * se ve.
 */
const origen = 'apps/web/public/examples/genshin.zenith.json';
const destino = 'libs/core-engine/test-fixtures/gacha.zenith.json';

const pkg = JSON.parse(readFileSync(origen, 'utf8'));

/**
 * El fixture no debe pedir red: el test corre sin servidor y sin dataset.
 * Se quitan los punteros a datos remotos; el resto se queda igual.
 */
delete pkg.template.datasets;
if (pkg.template.extensions?.inventory) {
  const inv = pkg.template.extensions.inventory;
  delete inv.catalogUrl;
  delete inv.catalogSha256;
}

writeFileSync(destino, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
JSON.parse(readFileSync(destino, 'utf8'));

const t = pkg.template;
console.log('fixture regenerado:', destino);
console.log('  perfiles:', t.baseProfiles.length);
console.log('  sets:', t.sets.length);
console.log('  objetivos:', t.objectives.length);
console.log('  datasets remotos:', t.datasets ? 'SI' : 'quitados');
console.log('  allowBuffs:', t.allyBuffs?.map((b) => b.id).join(', ') ?? '(ninguno)');
