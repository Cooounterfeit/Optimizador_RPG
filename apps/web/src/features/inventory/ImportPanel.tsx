import { useMemo, useRef, useState } from 'react';

import {
  addItems,
  importInventory,
  parsePackage,
  type GamePackage,
} from '@zenith/data-access';
import { projectProfile } from '@zenith/core-engine';
import { clampTalent, importGood, inventoryRules, type ImportResult } from '@zenith/inventory';
import { baseOf, baseValue, constellationKeyOf, talentLevelKeysOf, type GameTemplate } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import {
  getGameRepository,
  getImagesRepository,
  getInventoryRepository,
  getProfileBaseRepository,
  getEquipmentRepository,
} from '../game/repositories';
import { equipPlan } from '../game/equipped-from-good';
import { inventoryCopy } from './copy';
import { TableImport } from './TableImport';
import { useInventoryCatalog } from './useInventoryCatalog';
import { useWeaponEffects, stacksCondDe } from './useWeaponEffects';

type Kind = 'good' | 'package' | 'unknown';

interface ImportPanelProps {
  template: GameTemplate;
  onImported: () => void;
}

const messageOf = (cause: unknown): string =>
  cause instanceof Error && cause.message ? cause.message : inventoryCopy.errors.unknown;

function detect(raw: unknown): Kind {
  if (typeof raw !== 'object' || raw === null) return 'unknown';
  const record = raw as Record<string, unknown>;
  if (record.zenith === '0.1') return 'package';
  if (record.format === 'GOOD' || Array.isArray(record.artifacts)) return 'good';
  return 'unknown';
}

export function ImportPanel({ template, onImported }: ImportPanelProps) {
  const inventory = useInventoryCatalog(template);
  /**
   * Efectos que el catalogo resume mal o no trae (el Tome pierde su +16 % de HP). Se leen del
   * texto del dataset y entran al crear la pieza. Si el dataset no esta, la funcion no aporta nada.
   */
  const weaponEffects = useWeaponEffects(template);
  const rules = useMemo(() => inventoryRules(template), [template]);
  const input = useRef<HTMLInputElement>(null);
  const [raw, setRaw] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** Resumen del equipamiento automatico tras importar un GOOD. */
  const [equipped, setEquipped] = useState<{ characters: number; unknown: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [minLevel, setMinLevel] = useState(0);
  const [minRarity, setMinRarity] = useState(0);
  const [includeEntries, setIncludeEntries] = useState(true);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  /**
   * Una tabla pegada y un archivo son dos formas de lo mismo, pero no conviven:
   * elegir una esconde la otra. Se declara aqui y no en dos componentes para que
   * el usuario no pueda tener las dos a medio hacer a la vez.
   */
  const [source, setSource] = useState<'file' | 'table'>('file');

  const kind = useMemo(() => detect(raw), [raw]);
  const entrySlot = rules?.weaponSlot;
  const artifactLevelMax = rules?.artifactLevelRange.max;
  const rarityMax = rules ? Math.max(...rules.rarities) : undefined;
  const entriesLabel = rules?.labels.entries ?? inventoryCopy.import.entries;
  const includeEntriesLabel =
    rules?.labels.includeEntries ?? inventoryCopy.import.includeEntries;

  /**
   * El catalogo solo hace falta para las ENTRADAS. `importGood` lo consulta al
   * recorrer `weapons` y no lo toca al recorrer `artifacts`, asi que un catalogo
   * vacio importa las piezas y se salta las entradas —que es exactamente lo que
   * pasa cuando la URL del catalogo ya no existe.
   *
   * Antes se exigia `status === 'ready'` y eso convertia un catalogo caido en
   * "no se puede importar nada", que es falso.
   */
  const catalogReady = inventory.status === 'ready';

  const goodResult = useMemo<ImportResult | null>(() => {
    if (kind !== 'good') return null;
    const usable =
      inventory.status === 'ready'
        ? inventory.catalog
        : { kind: 'inventory' as const, entries: [], curves: {} };
    try {
      return importGood(raw, template, usable, {
        minLevel,
        minRarity,
        // Sin catalogo las entradas no se pueden resolver: pedirlas solo
        // sumaria omisiones sin motivo.
        includeEntries: includeEntries && Boolean(entrySlot) && catalogReady,
        entrySlot,
        weaponEffects,
        weaponStacksCond: stacksCondDe(template),
      });
    } catch {
      return null;
    }
  }, [
    kind,
    catalogReady,
    inventory.status,
    inventory.catalog,
    raw,
    template,
    minLevel,
    minRarity,
    includeEntries,
    entrySlot,
    weaponEffects,
  ]);

  const packagePreview = useMemo<{ pkg: GamePackage | null; error: string | null }>(() => {
    if (kind !== 'package') return { pkg: null, error: null };
    try {
      return { pkg: parsePackage(raw), error: null };
    } catch (cause) {
      return { pkg: null, error: messageOf(cause) };
    }
  }, [kind, raw]);

  const previewItems = goodResult?.items ?? packagePreview.pkg?.items ?? [];
  const statIds = useMemo(() => new Set(template.stats.map((stat) => stat.id)), [template]);
  const slotIds = useMemo(() => new Set(template.slots.map((slot) => slot.id)), [template]);
  const knownStats = useMemo(
    () =>
      new Set(
        previewItems.flatMap((item) => Object.keys(item.stats)).filter((id) => statIds.has(id)),
      ).size,
    [previewItems, statIds],
  );
  const badSlots = useMemo(
    () => previewItems.filter((item) => !slotIds.has(item.slot)).length,
    [previewItems, slotIds],
  );
  const canImport =
    previewItems.length > 0 && badSlots < previewItems.length && !packagePreview.error && !busy;

  const reset = () => {
    setRaw(null);
    setFileName('');
    setError(null);
    setDone(null);
  };

  const load = async (file: File) => {
    setError(null);
    setDone(null);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      setRaw(parsed);
      setFileName(file.name);
      if (detect(parsed) === 'unknown') setError(inventoryCopy.import.errors.unknown);
    } catch {
      setRaw(null);
      setFileName('');
      setError(inventoryCopy.import.errors.json);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'good' && goodResult) {
        await addItems(
          goodResult.items,
          template.gameId,
          { inventory: getInventoryRepository() },
          mode,
        );
        /**
         * Los personajes del archivo traen NIVEL, ascension, talentos y
         * constelacion. Se guardan como valores base del perfil —el mismo sitio
         * que usa la hoja— en vez de en un deposito aparte: son numeros del
         * personaje, y el motor ya los expone como `base_<clave>`.
         *
         * El NIVEL se guardaba en el archivo y no se leia: todos los personajes
         * quedaban a nivel 1 aunque el GOOD dijera 90. Ahora se escribe la clave
         * de nivel y se PROYECTA la base a ese nivel, porque la plantilla
         * publica el perfil a nivel 1: sin la proyeccion el numero de nivel y
         * los stats se contradirian.
         *
         * El talento se recorta al tope de su ascension: un save puede venir de
         * una version distinta de la tabla, y aceptarlo sin mas daria un numero
         * que el juego no permite.
         */
        let withTalents = 0;
        const profileBase = getProfileBaseRepository();
        const levelKey = template.leveling?.levelKey;

        /**
         * Se busca el perfil por id, por nombre visible y por `assetKey`.
         *
         * Antes solo se comparaba `id` y `name`, y `name` es "Ganyu · Arco": el
         * segundo termino no acertaba nunca. Con nombres que no coinciden (el
         * GOOD llama "TravelerCryo" a lo que la plantilla llama "Traveler") se
         * perdian talentos en silencio.
         */
        const perfilDe = (key: string) => {
          const k = key.trim().toLowerCase();
          const visible = (name: string) => String(name).split('·')[0].trim().toLowerCase();
          return (
            template.baseProfiles.find((entry) => entry.id.toLowerCase() === k) ??
            template.baseProfiles.find((entry) => visible(entry.name) === k) ??
            template.baseProfiles.find((entry) => (entry.assetKey ?? '').toLowerCase() === k) ??
            // Ultimo recurso: "TravelerCryo" empieza por "Traveler".
            template.baseProfiles.find((entry) => k.startsWith(entry.id.toLowerCase()))
          );
        };

        for (const character of goodResult.characters) {
          const profile = perfilDe(character.key);
          if (!profile) continue;
          const ascension = character.ascension ?? 0;
          const talent = character.talent ?? {};
          const nivel = typeof character.level === 'number' ? character.level : undefined;

          /**
           * Nivel y stats tienen que moverse JUNTOS.
           *
           * La plantilla publica cada perfil a nivel 1. Escribir el nivel sin
           * proyectar dejaria un personaje "nivel 90" con 763 de vida, asi que
           * primero se calcula la base a ese nivel y luego se anaden talentos y
           * constelacion encima.
           *
           * `projectProfile` solo SUBE de nivel y rechaza el mismo nivel, de ahi
           * la comprobacion: si el archivo dice el nivel actual no hay nada que
           * proyectar y la base se queda como esta.
           */
          let stats: Record<string, number> = { ...baseOf(profile) };
          if (levelKey && nivel !== undefined && template.leveling) {
            const nivelBase = Number(baseValue(profile, levelKey) ?? template.leveling.min);
            if (nivel > nivelBase) {
              const proyectado = projectProfile(template, profile, nivel);
              if (proyectado.ok) stats = proyectado.base;
            }
          }

          /**
           * Talentos y rango van al final: son numeros del personaje, no
           * estadisticas que crezcan con el nivel, y sobreescribirlos con la
           * base proyectada los borraria.
           *
           * SOLO SE ESCRIBE LO QUE EL PERFIL YA DECLARA
           * -------------------------------------------
           * GOOD es el formato de UN juego y trae talentos y rango siempre. Si
           * se escribieran sin mirar, un juego sin esos conceptos acabaria con
           * claves inventadas en la base del personaje: el motor las expondria
           * como `base_<clave>` y un `if` de la plantilla las leeria como si
           * existieran, sin un solo error. La guarda es la misma que usa
           * `CharacterPanel`: la clave tiene que estar en la base del perfil.
           *
           * Los nombres de las claves de talento salen de la plantilla
           * (`talentVars.talentLevelKeys`, con los de siempre como defecto) y el
           * rango de `leveling.constellationKey`. El nivel ya se resuelve arriba
           * con `levelKey`.
           */
          const declara = (clave: string) => typeof stats[clave] === 'number';
          const [autoKey, skillKey, burstKey] = talentLevelKeysOf(template.talentVars);
          const nivelDeRango = constellationKeyOf(template.leveling);
          const talentos: [string, number | undefined][] = [
            [autoKey, talent.auto],
            [skillKey, talent.skill],
            [burstKey, talent.burst],
          ];
          const talentBase: Record<string, number> = {};
          for (const [clave, valor] of talentos) {
            if (valor === undefined || !declara(clave)) continue;
            talentBase[clave] = clampTalent(valor, ascension);
          }
          const base = {
            ...stats,
            ...talentBase,
            ...(character.constellation !== undefined && declara(nivelDeRango)
              ? { [nivelDeRango]: character.constellation }
              : {}),
            ...(levelKey && nivel !== undefined ? { [levelKey]: nivel } : {}),
          };
          await profileBase.save(template.gameId, profile.id, base);
          withTalents++;
        }
        setDone(
          withTalents > 0
            ? inventoryCopy.import.doneGoodWithCharacters(goodResult.items.length, withTalents)
            : inventoryCopy.import.doneGood(goodResult.items.length),
        );

        /**
         * EQUIPAR. El GOOD trae `location` en cada pieza y hasta ahora se
         * guardaba sin que nadie lo leyera: al importar habia que vestir a mano
         * a todo el mundo aunque el archivo dijera quien lleva que. GO hace
         * esto al importar, y es lo que se espera.
         *
         * Se equipa a TODOS los personajes de la plantilla, no solo a los
         * aliados: el que se optimiza tiene su propia hoja, pero su build
         * tambien debe aparecer puesta.
         *
         * Un personaje del archivo que la plantilla no tiene no se pierde: se
         * cuenta y se dice, porque si no el jugador veria el inventario lleno y
         * a su personaje sin nada, sin saber por que.
         */
        const plan = equipPlan(template, goodResult.items);
        const equip = getEquipmentRepository();
        let conBuild = 0;
        for (const [profileId, slots] of Object.entries(plan.builds)) {
          await equip.save(template.gameId, profileId, slots);
          conBuild += 1;
        }
        setEquipped({
          characters: conBuild,
          unknown: plan.desconocidos,
        });
      } else if (kind === 'package' && packagePreview.pkg) {
        const result = await importInventory(
          raw,
          template.gameId,
          {
            games: getGameRepository(),
            inventory: getInventoryRepository(),
            images: getImagesRepository(),
          },
          { mode },
        );
        setDone(inventoryCopy.import.donePackage(result.items));
      }
      onImported();
      setRaw(null);
      setFileName('');
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={source === 'file'}
            onClick={() => setSource('file')}
            className={`rounded-[2px] border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
              source === 'file'
                ? 'border-line-strong bg-surface text-foreground'
                : 'border-line text-muted-foreground hover:text-foreground'
            }`}
          >
            {inventoryCopy.import.tabFile}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === 'table'}
            onClick={() => setSource('table')}
            className={`rounded-[2px] border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
              source === 'table'
                ? 'border-line-strong bg-surface text-foreground'
                : 'border-line text-muted-foreground hover:text-foreground'
            }`}
          >
            {inventoryCopy.import.tabTable}
          </button>
        </div>

        {source === 'table' ? (
          <div className="grid gap-3">
            <TableImport
              template={template}
              onReady={async (items) => {
                setBusy(true);
                setError(null);
                try {
                  await addItems(
                    items,
                    template.gameId,
                    { inventory: getInventoryRepository() },
                    mode,
                  );
                  setDone(inventoryCopy.tableImport.done.replace('{n}', String(items.length)));
                  onImported();
                } catch (cause) {
                  setError(messageOf(cause));
                } finally {
                  setBusy(false);
                }
              }}
            />
            <label className="grid gap-1 text-[12px]">
              <span className="text-muted-foreground">{inventoryCopy.import.mode}</span>
              <select
                value={mode}
                onChange={(event) => setMode(event.target.value as 'merge' | 'replace')}
                className="h-[32px] rounded-[2px] border border-line-strong bg-transparent px-2 text-[12px]"
              >
                <option value="merge">{inventoryCopy.import.merge}</option>
                <option value="replace">{inventoryCopy.import.replace}</option>
              </select>
            </label>
            {error ? (
              <p role="alert" className="text-[12.5px] text-[oklch(0.78_0.16_25)]">
                {error}
              </p>
            ) : null}
            {done ? (
              <p className="text-[12.5px] font-semibold text-[oklch(0.78_0.13_150)]">{done}</p>
            ) : null}
          </div>
        ) : (
      <section className="rounded-[6px] border border-line-strong">
        <div
          className="px-6 py-10 text-center"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file) void load(file);
          }}
        >
          <p className="label-caps">{inventoryCopy.import.eyebrow}</p>
          <h2 className="mt-2 text-md font-bold">{inventoryCopy.import.title}</h2>
          <p className="mx-auto mt-2 max-w-[54ch] text-[13px] leading-relaxed text-muted-foreground">
            {inventoryCopy.import.body}
          </p>

          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            aria-label={inventoryCopy.import.fileLabel}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void load(file);
              event.target.value = '';
            }}
          />

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" onClick={() => input.current?.click()}>
              {inventoryCopy.import.action}
            </Button>
            {raw !== null ? (
              <Button type="button" variant="outline" onClick={reset}>
                {inventoryCopy.import.reset}
              </Button>
            ) : null}
          </div>
          <p className="mt-3 font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
            {inventoryCopy.import.formats}
          </p>
          {fileName ? (
            <p className="mt-2 truncate text-[12px] text-muted-foreground">{fileName}</p>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="border-t border-line px-6 py-3 text-[12.5px] text-[oklch(0.78_0.16_25)]">
            {error}
          </p>
        ) : null}
        {done ? (
          <p className="border-t border-line px-6 py-3 text-[12.5px] font-semibold text-[oklch(0.78_0.13_150)]">
            {done}
          </p>
        ) : null}
        {/*
          Se dice QUE personajes quedaron equipados y cuales no se reconocieron.
          Sin esto, el jugador ve el inventario lleno y a su personaje sin nada,
          y no hay forma de saber si el archivo no traia `location` o si el
          nombre no coincidia.
        */}
        {equipped ? (
          <div className="border-t border-line px-6 py-3 text-[12.5px]">
            <p className="m-0 text-[oklch(0.78_0.13_150)]">
              {inventoryCopy.import.equipped.replace('{n}', String(equipped.characters))}
            </p>
            {equipped.unknown.length ? (
              <p className="m-0 mt-1 text-[oklch(0.80_0.11_72)]">
                {inventoryCopy.import.equippedUnknown.replace(
                  '{names}',
                  equipped.unknown.slice(0, 6).join(', '),
                )}
                {equipped.unknown.length > 6 ? ` +${equipped.unknown.length - 6}` : ''}
              </p>
            ) : null}
          </div>
        ) : null}
        {kind === 'good' && inventory.status === 'loading' ? (
          <p className="border-t border-line px-6 py-3 text-[12.5px] text-muted-foreground">
            {inventoryCopy.catalog.loading}
          </p>
        ) : null}
        {/*
          Un catalogo que no carga NO impide importar: las piezas traen su stat
          principal en el archivo. Se dice lo que se pierde —las entradas— y se
          deja seguir, en vez de bloquear la pantalla entera.
        */}
        {kind === 'good' && inventory.status === 'error' ? (
          <p className="border-t border-line px-6 py-3 text-[12.5px] text-[oklch(0.80_0.11_72)]">
            {inventoryCopy.catalog.withoutCatalog}{' '}
            <button type="button" className="underline" onClick={inventory.retry}>
              {inventoryCopy.retry}
            </button>
          </p>
        ) : null}
        {kind === 'good' && inventory.status === 'idle' ? (
          <p className="border-t border-line px-6 py-3 text-[12.5px] text-[oklch(0.80_0.11_72)]">
            {inventoryCopy.catalog.withoutCatalog}
          </p>
        ) : null}
        {packagePreview.error ? (
          <p role="alert" className="border-t border-line px-6 py-3 text-[12.5px] text-[oklch(0.78_0.16_25)]">
            {packagePreview.error}
          </p>
        ) : null}
      </section>
        )}
      </div>

      {source === 'file' && previewItems.length > 0 ? (
        <aside className="rounded-[6px] border border-line px-4 py-4">
          <p className="label-caps">{inventoryCopy.import.preview}</p>
          <dl className="mt-3 grid gap-2 text-[12.5px]">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{inventoryCopy.import.objects}</dt>
              <dd className="font-mono tabular-nums">{previewItems.length}</dd>
            </div>
            {goodResult ? (
              <>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{inventoryCopy.import.artifacts}</dt>
                  <dd className="font-mono tabular-nums">{goodResult.artifacts}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{entriesLabel}</dt>
                  <dd className="font-mono tabular-nums">{goodResult.entries}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{inventoryCopy.import.skipped}</dt>
                  <dd className="font-mono tabular-nums">{goodResult.skipped}</dd>
                </div>
              </>
            ) : null}
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{inventoryCopy.import.recognized}</dt>
              <dd className="font-mono tabular-nums">{knownStats}</dd>
            </div>
            {goodResult && goodResult.characters.length > 0 ? (
              /*
                Los personajes son lo que rellena talentos y constelacion sin
                teclear nada. Ensenarlos en la preview es lo que hace que el
                autor sepa que ese trabajo se va a hacer solo.
              */
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{inventoryCopy.import.characters}</dt>
                <dd className="font-mono tabular-nums">{goodResult.characters.length}</dd>
              </div>
            ) : null}
            {badSlots > 0 ? (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{inventoryCopy.import.missingSlots}</dt>
                <dd className="font-mono tabular-nums text-[oklch(0.78_0.16_25)]">{badSlots}</dd>
              </div>
            ) : null}
          </dl>

          {kind === 'good' ? (
            <div className="mt-4 grid gap-3 border-t border-line pt-4">
              <label className="grid gap-1 text-[12px]">
                <span className="text-muted-foreground">{inventoryCopy.import.minLevel}</span>
                <input
                  type="number"
                  min={0}
                  max={artifactLevelMax}
                  value={minLevel}
                  onChange={(event) => setMinLevel(Number(event.target.value))}
                  className="h-[32px] rounded-[2px] border border-line-strong bg-transparent px-2 font-mono text-[12px]"
                />
              </label>
              <label className="grid gap-1 text-[12px]">
                <span className="text-muted-foreground">{inventoryCopy.import.minRarity}</span>
                <input
                  type="number"
                  min={1}
                  max={rarityMax}
                  value={minRarity}
                  onChange={(event) => setMinRarity(Number(event.target.value))}
                  className="h-[32px] rounded-[2px] border border-line-strong bg-transparent px-2 font-mono text-[12px]"
                />
              </label>
              {entrySlot ? (
                <label className="flex items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={includeEntries}
                    onChange={(event) => setIncludeEntries(event.target.checked)}
                  />
                  {includeEntriesLabel}
                </label>
              ) : null}
            </div>
          ) : null}

          <label className="mt-4 grid gap-1 border-t border-line pt-4 text-[12px]">
            <span className="text-muted-foreground">{inventoryCopy.import.mode}</span>
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as 'merge' | 'replace')}
              className="h-[32px] rounded-[2px] border border-line-strong bg-transparent px-2 text-[12px]"
            >
              <option value="merge">{inventoryCopy.import.merge}</option>
              <option value="replace">{inventoryCopy.import.replace}</option>
            </select>
          </label>

          {badSlots > 0 && badSlots === previewItems.length ? (
            <p role="alert" className="mt-3 text-[11.5px] text-[oklch(0.78_0.16_25)]">
              {inventoryCopy.import.errors.slots}
            </p>
          ) : null}

          <Button
            type="button"
            className="mt-4 w-full justify-center"
            disabled={!canImport}
            onClick={() => void confirm()}
          >
            {busy ? inventoryCopy.import.importing : inventoryCopy.import.confirm}
          </Button>
        </aside>
      ) : null}
    </div>
  );
}
