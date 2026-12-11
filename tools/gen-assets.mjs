/**
 * Genera `template.assets` desde los datos publicos de Enka.
 *
 * No inventa rutas: usa el campo `Icon`/`AssetKey` que ya trae cada dato y
 * comprueba con un HEAD que la imagen existe antes de declararla. Una URL que
 * da 404 deja un hueco en la interfaz que nadie nota hasta abrir la pantalla.
 *
 * Uso:
 *   node tools/gen-assets.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/gen-assets.mjs <zenith.json>');
  process.exit(1);
}

const RAW = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/';
const UI = 'https://enka.network/ui/';

const getJson = async (file) => {
  const r = await fetch(RAW + file);
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r.json();
};

const normalizar = (s) => String(s).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
/** `/ui/UI_X.png` o `UI_X` -> `UI_X.png` */
const aArchivo = (icon) => {
  if (!icon) return null;
  const limpio = icon.replace(/^\/?ui\//, '').replace(/\.png$/i, '');
  return limpio.endsWith('.png') ? limpio : `${limpio}.png`;
};

const main = async () => {
  const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
  const t = pkg.template;

  const [armas, reliquias, avatares, locs] = await Promise.all([
    getJson('weapons.json'),
    getJson('relics.json'),
    getJson('avatars.json'),
    getJson('locs.json'),
  ]);
  const en = locs.en ?? {};

  // ---------- armas: nombre -> icono ----------
  const armaPorNombre = new Map();
  for (const w of Object.values(armas)) {
    if (!w?.Icon) continue;
    // `locs.json` no trae todos los nombres; si falta, se cae al id y no entra.
    const nombre = en[String(w.NameTextMapHash)];
    if (!nombre) continue;
    const archivo = aArchivo(w.Icon);
    if (archivo) armaPorNombre.set(normalizar(nombre), archivo);
  }

  /**
   * El catalogo puede estar EMBEBIDO o en su archivo vecino.
   *
   * Leerlo solo de `t.extensions.inventory.catalog` con un `?? {}` fue un bug
   * mudo: al separar el catalogo de la plantilla, este generador se quedaba con
   * cero entradas y no generaba iconos de arma, sin fallar. Un `?? {}` convierte
   * "no encontre el catalogo" en "el catalogo esta vacio", que es peor.
   */
  const { loadCatalog } = await import('./lib/template-io.mjs');
  const catalogo = loadCatalog(pkg, zenithPath).catalog;
  const entradas = catalogo.entries ? Object.values(catalogo.entries) : [];
  /**
   * El catalogo mezcla ARMAS y SETS: las entradas de set vienen con
   * `type: null` y sin `stats`. Si no se filtran, el generador les busca un
   * icono de arma, no lo encuentra y las deja fuera sin decir nada — y esos
   * nombres son justo los que parecian "items sin imagen".
   */
  const armasDelCatalogo = entradas.filter((e) => e?.type === 'weapon');
  console.log(
    `catalogo: ${entradas.length} entradas · ${armasDelCatalogo.length} armas · ` +
      `${entradas.length - armasDelCatalogo.length} otras (sets)`,
  );

  const buscarArma = (nombre) =>
    armaPorNombre.get(normalizar(nombre)) ??
    armaPorNombre.get(normalizar(String(nombre).split(/[·'’]/)[0]));

  const weaponsMap = {};
  for (const e of armasDelCatalogo) {
    if (!e?.name) continue;
    const icono = buscarArma(e.name);
    if (icono) weaponsMap[e.name] = icono;
  }
  console.log(`armas con icono: ${Object.keys(weaponsMap).length}/${armasDelCatalogo.length}`);

  // ---------- personajes: la plantilla ya trae la clave del recurso ----------
  /**
   * Personajes por NOMBRE VISIBLE, no por `assetKey`.
   *
   * El nombre interno del recurso no coincide con el nombre del personaje y
   * falla justo en los que mas se usan: Amber -> `Ambor`, Hu Tao -> `Hutao`,
   * Jean -> `Qin`, Kazuha -> `Kazuha`, Raiden Shogun -> `Shougun`, Skirk ->
   * `SkirkNew`, Thoma -> `Tohma`. Adivinar variantes no escala.
   *
   * Lo estable es el id numerico del avatar y su nombre localizado, que si es
   * el nombre del personaje. Se empareja por ahi. Los perfiles llaman
   * "Thoma · Lanza", asi que se toma la parte anterior al "·".
   */
  const iconoPorNombre = new Map();
  for (const a of Object.values(avatares)) {
    const nombre = en[String(a.NameTextMapHash)];
    const archivo = aArchivo(a.SideIconName);
    if (!nombre || !archivo) continue;
    // `UI_AvatarIcon_Side_Ayaka` -> `UI_AvatarIcon_Ayaka`
    const principal = archivo.replace(/^UI_AvatarIcon_Side_/, 'UI_AvatarIcon_');
    iconoPorNombre.set(String(nombre).toLowerCase(), principal);
  }

  const charsMap = {};
  /** Rareza por personaje: el selector filtra por estrellas, como GO. */
  const charRarity = {};
  /**
   * Genshin codifica la calidad en el nombre del recurso, no en un numero.
   * `QUALITY_ORANGE_SP` son los viajeros y algunos invitados de 5 estrellas.
   */
  const ESTRELLAS = { QUALITY_ORANGE: 5, QUALITY_ORANGE_SP: 5, QUALITY_PURPLE: 4, QUALITY_BLUE: 3 };

  /** Nombre visible -> estrellas, del mismo campo `QualityType` del avatar. */
  const calidadPorNombre = new Map();
  for (const a of Object.values(avatares)) {
    const nombre = en[String(a.NameTextMapHash)];
    const estrellas = ESTRELLAS[String(a.QualityType)];
    if (nombre && estrellas) calidadPorNombre.set(String(nombre).toLowerCase(), estrellas);
  }

  for (const p of t.baseProfiles ?? []) {
    const clave = p.assetKey ?? p.id;
    const visible = String(p.name ?? p.id).split('·')[0].trim().toLowerCase();
    const icono =
      iconoPorNombre.get(visible) ?? iconoPorNombre.get(String(clave).toLowerCase());
    if (icono) charsMap[clave] = icono;

    const calidad = calidadPorNombre.get(visible);
    if (calidad !== undefined) charRarity[clave] = calidad;
  }
  console.log(
    `personajes: ${Object.keys(charsMap).length}/${(t.baseProfiles ?? []).length}` +
      ` · rareza: ${Object.keys(charRarity).length}`,
  );

  // ---------- sets: nombre -> iconos por ranura, via Items ----------
  const sets = reliquias.Sets ?? {};
  const items = reliquias.Items ?? {};
  const RANURAS = ['flower', 'plume', 'sands', 'goblet', 'circlet'];

  const setPorNombre = new Map();
  for (const [id, s] of Object.entries(sets)) {
    const nombre = en[String(s?.Name ?? s?.NameTextMapHash)];
    if (nombre) setPorNombre.set(normalizar(nombre), id);
  }

  /** Iconos de un set: se agrupan sus piezas por `EquipType` (0..4). */
  const iconosDeSet = (setId) => {
    const porRanura = {};
    for (const pieza of Object.values(items)) {
      if (String(pieza?.SetId) !== String(setId)) continue;
      const archivo = aArchivo(pieza.Icon);
      if (!archivo) continue;
      const ranura = RANURAS[pieza.EquipType];
      if (ranura) porRanura[ranura] = archivo;
    }
    return porRanura;
  };

  const artifactsMap = {};
  for (const set of t.sets ?? []) {
    const id = setPorNombre.get(normalizar(set.name)) ?? setPorNombre.get(normalizar(set.id));
    if (!id) continue;
    const porRanura = iconosDeSet(id);
    if (Object.keys(porRanura).length) artifactsMap[set.id] = porRanura;
  }
  console.log(`sets: ${Object.keys(artifactsMap).length}/${(t.sets ?? []).length}`);

  // ---------- verificar TODOS los iconos ----------
  /**
   * Se comprueban todos y no una muestra. Con una muestra, 29 personajes se
   * quedaron sin retrato sin que el generador dijera nada; el fallo solo se ve
   * al abrir el selector. Cuesta unas peticiones HEAD, se hace una vez.
   */
  const todos = [
    ...Object.values(charsMap),
    ...Object.values(weaponsMap),
    ...Object.values(artifactsMap).flatMap((r) => Object.values(r)),
  ];
  const unicos = [...new Set(todos)];

  const rotos = [];
  for (let i = 0; i < unicos.length; i += 40) {
    const lote = unicos.slice(i, i + 40);
    const res = await Promise.all(
      lote.map(async (path) => {
        try {
          return [path, (await fetch(UI + path, { method: 'HEAD' })).ok];
        } catch {
          return [path, false];
        }
      }),
    );
    for (const [path, ok] of res) if (!ok) rotos.push(path);
  }

  console.log(`iconos verificados: ${unicos.length - rotos.length}/${unicos.length}`);
  if (rotos.length) {
    console.error('no responden:', rotos.slice(0, 10).join(', '));
    console.error('No se escriben los assets hasta que todos respondan.');
    process.exit(1);
  }

  t.assets = {
    sources: [UI],
    ...(Object.keys(charsMap).length ? { characters: charsMap } : {}),
    ...(Object.keys(weaponsMap).length ? { weapons: weaponsMap } : {}),
    ...(Object.keys(artifactsMap).length ? { artifacts: artifactsMap } : {}),
    ...(Object.keys(charRarity).length ? { rarity: { characters: charRarity } } : {}),
  };
  writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  console.log('\nescrito:', JSON.stringify({
    characters: Object.keys(charsMap).length,
    weapons: Object.keys(weaponsMap).length,
    sets: Object.keys(artifactsMap).length,
    rarity: Object.keys(charRarity).length,
  }));
};

await main();
