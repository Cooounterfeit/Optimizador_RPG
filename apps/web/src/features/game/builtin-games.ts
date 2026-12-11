import { parsePackage, type GamePackage } from '@zenith/data-access';

import type { CatalogOptimizer } from '../catalog/types';

/**
 * Juegos integrados SOLO para mocks y e2e. Con Supabase configurado la
 * plantilla viene de `optimizers`; en produccion esta lista queda vacia.
 *
 * Un juego de ejemplo es CONTENIDO, no codigo: para anadir uno se suelta un
 * paquete en `/seeds` y se registra aqui. Lo que no puede pasar es que el
 * codigo del producto decida que juegos existen — el principio es que conoce
 * generos. Por eso esta lista vive detras de `VITE_USE_MOCKS` y no se usa con
 * Supabase configurado.
 */
export interface BuiltinGame {
  id: string;
  card: CatalogOptimizer;
  load(): Promise<GamePackage>;
}

const SEED_URL = '/seeds/gacha-demo.zenith.json';
const MINECRAFT_SEED = '/seeds/minecraft.zenith.json';

/**
 * Cache por URL.
 *
 * El paquete se pide una vez y se reutiliza; si falla, se olvida para que un
 * fallo de red no deje el juego roto hasta recargar la pagina.
 */
const seedCache = new Map<string, Promise<GamePackage>>();

const loadSeed = (url: string): Promise<GamePackage> => {
  const cached = seedCache.get(url);
  if (cached) return cached;

  const pkg = fetch(url)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`The seed is not available (${response.status}): ${url}`);
      }
      return parsePackage(await response.json());
    })
    .catch((cause) => {
      seedCache.delete(url);
      throw cause;
    });

  seedCache.set(url, pkg);
  return pkg;
};

const loadDemo = (): Promise<GamePackage> => loadSeed(SEED_URL);
const loadMinecraft = (): Promise<GamePackage> => loadSeed(MINECRAFT_SEED);

const demoCard: CatalogOptimizer = {
  id: 'gacha-demo',
  name: 'Astral Forge optimizer',
  gameName: 'Astral Forge',
  description:
    'A synthetic gacha game for demos: weapons, artifacts and a non-linear damage formula. Its data is public and forkable.',
  author: { id: 'zenith', displayName: 'ZenithOptimizer' },
  score: 160,
  votesCount: 0,
  createdAt: '2026-11-06T00:00:00.000Z',
  genres: ['Gacha'],
  published: true,
};

/**
 * Un juego real como CONTENIDO: el paquete trae sus 43 encantamientos, sus 40
 * efectos y su catalogo, y el motor no sabe que es Minecraft. Los iconos salen
 * de `/datasets/minecraft`, copiados junto al seed para que la demo funcione sin
 * red.
 */
const minecraftCard: CatalogOptimizer = {
  id: 'minecraft-demo',
  name: 'Minecraft optimizer',
  gameName: 'Minecraft',
  description:
    'A survival sandbox where every enchantment, potion and piece of gear is data: the same engine, no game code.',
  author: { id: 'zenith', displayName: 'ZenithOptimizer' },
  score: 0,
  votesCount: 0,
  createdAt: '2026-12-10T00:00:00.000Z',
  genres: ['Sandbox', 'Survival'],
  cover: '/datasets/minecraft/images/Main2.webp',
  published: true,
};

/**
 * Solo lo consume el repositorio mock (sin Supabase). Con Supabase configurado
 * el hub lee los optimizadores publicados y esta tarjeta no aparece.
 */
export const builtinGames: BuiltinGame[] = [
  {
    id: 'gacha-demo',
    card: demoCard,
    load: loadDemo,
  },
  {
    id: 'minecraft-demo',
    card: minecraftCard,
    load: loadMinecraft,
  },
];

export const builtinCards: CatalogOptimizer[] = builtinGames.map((game) => game.card);

export function findBuiltinGame(id: string): BuiltinGame | undefined {
  return builtinGames.find((game) => game.id === id);
}
