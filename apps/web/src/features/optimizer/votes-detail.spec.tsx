import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { BuildRepository, LevelHistoryRepository, SkillsRepository } from '@zenith/data-access';
import type { GameTemplate, Item } from '@zenith/shared-types';

import { SAMPLE_USER } from '../auth/test-auth';
import { mockCatalogRepository, setCatalogRepository } from '../catalog/catalog-repository';
import type { CatalogOptimizer } from '../catalog/types';
import { getVoteRepository, setVoteRepository, type VoteRepository } from '../catalog/vote-repository';
import {
  fakeEquipmentRepository,
  fakeGameRepository,
  fakeInventoryRepository,
  fakeOptimizerRepository,
  fakeProfileBaseRepository,
} from '../game/testing';
import {
  setBuildRepository,
  setEquipmentRepository,
  setGameRepository,
  setInventoryRepository,
  setLevelHistoryRepository,
  setProfileBaseRepository,
  setSkillsRepository,
} from '../game/repositories';
import {
  defaultOptimizerRepository,
  setOptimizerRepository,
  type OptimizerRecord,
} from './optimizer-repository';
import { renderWorkspace } from './workspace/testing';

/** En jsdom `import.meta.url` no siempre es `file:`, asi que se ubica la raiz. */
const workspaceRoot = (() => {
  const cwd = process.cwd();
  const candidates = [cwd, resolve(cwd, '..'), resolve(cwd, '../..'), resolve(cwd, '../../..')];
  const found = candidates.find((candidate) =>
    existsSync(resolve(candidate, 'apps/web/public/seeds/gacha-demo.zenith.json')),
  );
  if (!found) throw new Error('Workspace root not found');
  return found;
})();

const seed = JSON.parse(
  readFileSync(resolve(workspaceRoot, 'apps/web/public/seeds/gacha-demo.zenith.json'), 'utf8'),
) as { template: GameTemplate; items: Item[] };

const OPTIMIZER_ID = '11111111-1111-4111-8111-111111111111';

const record = (published = true): OptimizerRecord => ({
  id: OPTIMIZER_ID,
  name: seed.template.name,
  gameName: seed.template.name,
  description: seed.template.description,
  template: seed.template,
  sampleItems: seed.items,
  published,
});

const card = (authorId: string, score = 5): CatalogOptimizer => ({
  id: OPTIMIZER_ID,
  name: seed.template.name,
  gameName: seed.template.name,
  description: seed.template.description,
  author: { id: authorId, displayName: authorId },
  score,
  votesCount: score,
  createdAt: new Date().toISOString(),
  genres: [],
  published: true,
});

let llamadas: string[] = [];

const voteRepo = (overrides: Partial<VoteRepository> = {}): VoteRepository => ({
  mine: async () => [],
  vote: async (id) => {
    llamadas.push(`vote ${id}`);
  },
  unvote: async (id) => {
    llamadas.push(`unvote ${id}`);
  },
  ...overrides,
});

const skillsRepo = (): SkillsRepository => ({
  load: async () => ({}),
  save: async () => undefined,
});

const levelHistoryRepo = (): LevelHistoryRepository => ({
  list: async () => [],
  recordLevel: async () => [],
  removeLevel: async () => [],
  clear: async () => undefined,
});

const buildsRepo = (): BuildRepository =>
  ({
    list: async () => [],
    get: async () => undefined,
    create: async (build: unknown) => build as never,
    update: async (build: unknown) => build as never,
    duplicate: async (build: unknown) => build as never,
    remove: async () => undefined,
    removeByGame: async () => undefined,
  }) as unknown as BuildRepository;

interface Options {
  user?: typeof SAMPLE_USER | null;
  author?: string;
  score?: number;
  published?: boolean;
  votes?: Partial<VoteRepository>;
}

const setup = (options: Options = {}) => {
  const { user = SAMPLE_USER, author = 'otra', score = 5, published = true } = options;
  llamadas = [];
  setOptimizerRepository(fakeOptimizerRepository({ getOptimizer: async () => record(published) }));
  setCatalogRepository({
    list: async () => [card(author, score)],
    get: async () => (published ? card(author, score) : undefined),
  });
  setVoteRepository(voteRepo(options.votes));
  setGameRepository(fakeGameRepository().repo);
  setInventoryRepository(fakeInventoryRepository(seed.items));
  setEquipmentRepository(fakeEquipmentRepository());
  setProfileBaseRepository(fakeProfileBaseRepository());
  setSkillsRepository(skillsRepo());
  setLevelHistoryRepository(levelHistoryRepo());
  setBuildRepository(buildsRepo());
  return renderWorkspace(`/optimizer/${OPTIMIZER_ID}`, { user });
};

const star = (name: RegExp) => screen.findByRole('button', { name });

afterEach(() => {
  setOptimizerRepository(defaultOptimizerRepository);
  setCatalogRepository(mockCatalogRepository);
  setVoteRepository(getVoteRepository());
});

describe('estrella en la ficha del optimizador', () => {
  it('vota un optimizador ajeno y el contador sube al instante', async () => {
    setup();
    fireEvent.click(await star(/Vote for .* \(5\)/));

    expect(await star(/Remove your vote from .* \(6\)/)).toBeTruthy();
    expect(llamadas).toEqual([`vote ${OPTIMIZER_ID}`]);
  });

  it('el autor ve la estrella deshabilitada y no puede votarse', async () => {
    setup({ author: SAMPLE_USER.id, score: 3 });
    const boton = await star(/You cannot vote for your own optimizer/);

    expect(boton.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(boton);
    await waitFor(() => expect(llamadas).toEqual([]));
  });

  it('un borrador no ofrece votarse', async () => {
    setup({ published: false });

    expect(await screen.findByRole('heading', { name: seed.template.name })).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Vote for|Sign in to vote|You cannot vote/ }),
    ).toBeNull();
  });

  it('sin sesion la estrella pide iniciar sesion', async () => {
    setup({ user: null });
    const boton = await star(/Sign in to vote/);

    expect(boton.textContent).toContain('5');
  });
});
