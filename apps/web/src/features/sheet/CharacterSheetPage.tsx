import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { currentLevel } from '@zenith/core-engine';
import type { Codex } from '@zenith/datasets';
import type { Equipment, Item } from '@zenith/shared-types';

import { buttonVariants } from '../../components/ui/Button';
import { cn } from '../../lib/cn';
import { EmptyState } from '../catalog/components/EmptyState';
import { useDataset } from '../datasets/useDataset';
import { inventoryRules } from '@zenith/inventory';
import { CharacterPickerDialog } from '../game/CharacterPicker';
import { itemFitsProfile } from '../game/equipped-from-good';
import { ownerNamesOf } from '../game/item-owners';
import { useAllEquipment } from '../game/useAllEquipment';
import { useEquipment } from '../game/useEquipment';
import { useProfileBase } from '../game/useProfileBase';
import { LevelHistoryPanel } from '../optimizer/LevelHistoryPanel';
import { TalentPanel, talentTrees } from '../optimizer/cockpit/TalentPanel';
import { buildSolveRequest } from '../optimizer/request';
import { useOptimizer } from '../optimizer/useOptimizer';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';
import { EquipmentDoll } from './EquipmentDoll';
import { RanksPanel } from './RanksPanel';
import { SheetStats } from './SheetStats';
import { SlotPicker } from './SlotPicker';
import { sheetCopy } from './copy';
import { rankKeyOf, rankPlanOf, sheetSectionsOf, type SheetSection } from './sections';

/** Lista vacia estable: `inventory.items ?? []` crearia un array nuevo en cada render. */
const NO_ITEMS: Item[] = [];

/**
 * Hoja de personaje: vestir por ranura y ver como rinde. Es la version nueva de
 * `demo/src/views/CharacterView.tsx`.
 *
 * Guarda solo decisiones (ranuras, base del perfil, habilidades, historial); los
 * numeros salen de `evaluar` en cada cambio. La evaluacion corre en el worker de
 * `useOptimizer`, con un worker propio: mirar la hoja no corta una busqueda.
 */
export function CharacterSheetPage() {
  const { id, template, inventory, skills } = useOptimizerWorkspace();
  const inventoryForGame =
    template && inventory.loadedFor === template.gameId ? inventory.items : null;
  const { selection: skillSelection } = skills;

  const [profileId, setProfileId] = useState('');
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tab, setTab] = useState<SheetSection>('equipment');
  const [saveError, setSaveError] = useState<string | null>(null);

  /**
   * Quien lleva cada pieza de TODO el equipamiento, con nombre.
   *
   * Se lee aqui y no en el selector de ranura: el mapa es uno para la pagina y
   * se reutiliza cada vez que se abre un dialogo. Dentro del dialogo se volvia
   * a consultar en cada apertura y los avisos de "equipada por" llegaban tarde.
   */
  const allEquipment = useAllEquipment(template?.gameId, template);
  const ownerNames = useMemo(
    () => ownerNamesOf(allEquipment.builds, template),
    [allEquipment.builds, template],
  );

  const { evaluation, evaluationError, evaluating, evaluate } = useOptimizer();

  const templateProfile =
    template?.baseProfiles.find((entry) => entry.id === profileId) ?? template?.baseProfiles[0];
  const {
    base: profileBase,
    save: saveProfileBase,
    ready: profileBaseReady,
  } = useProfileBase(template?.gameId, templateProfile);
  const {
    equipment,
    save: saveEquipment,
    ready: equipmentReady,
  } = useEquipment(template?.gameId, templateProfile?.id, inventoryForGame);

  /**
   * El perfil con la base efectiva del jugador (nivel subido incluido), no la
   * publicada en la plantilla. Es la misma que viaja al motor: si la hoja
   * mostrara la de la plantilla, el nivel y los numeros se contradirian.
   */
  const profile = templateProfile ? { ...templateProfile, base: profileBase } : undefined;

  /**
   * El codex solo se descarga cuando hace falta: la pestana de constelaciones.
   *
   * `useDataset` lee primero la base local, asi que abrir la hoja con el
   * dataset ya cacheado no gasta red.
   */
  const codexRef = template?.datasets?.codex ?? null;
  const codex = useDataset(template?.gameId ?? '', codexRef ? 'codex' : null, codexRef);

  /**
   * El contenido llega como `unknown` porque se valida en tiempo de ejecucion
   * con el esquema del `kind`. Aqui se estrecha al tipo del codex: si el
   * dataset no paso el esquema, `useDataset` ya esta en estado `error` y no
   * llega hasta aqui.
   */
  const codexContent = codex.status === 'ready' ? (codex.content as Codex) : undefined;

  const items = inventory.items ?? NO_ITEMS;
  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  useEffect(() => {
    setProfileId('');
    setOpenSlot(null);
    setPickerOpen(false);
    setTab('equipment');
    setSaveError(null);
  }, [id]);

  const request = useMemo(() => {
    if (!template || !templateProfile || !profileBaseReady) return null;
    return buildSolveRequest({
      template,
      profileId: templateProfile.id,
      profileBase,
      items,
      objectiveId: template.objectives[0]?.id ?? '',
      constraints: [],
      skills: skillSelection,
    });
  }, [template, templateProfile, profileBaseReady, profileBase, items, skillSelection]);

  useEffect(() => {
    if (!request || !equipmentReady) return;
    evaluate(request, equipment);
  }, [request, equipment, equipmentReady, evaluate]);

  if (!template) return null;

  if (!template.baseProfiles.length) {
    return (
      <div className="mx-auto max-w-[720px] px-6 py-24">
        <EmptyState title={sheetCopy.eyebrow} body={sheetCopy.noProfiles} />
      </div>
    );
  }

  if (!profile) return null;

  const level = currentLevel(template, profile);
  /**
   * Que pestanas existen lo dice la PLANTILLA, no una lista escrita aqui: equipo
   * siempre, niveles si declara `leveling`, talentos si declara arboles y rangos
   * si declara rangos. `sheetCopy.tabs` solo pone el texto de cada una.
   */
  const sections = sheetSectionsOf(template).map((sectionId) => ({
    id: sectionId,
    label: sheetCopy.tabs[sectionId],
  }));
  /** Si la pestana guardada dejo de existir (otra plantilla), se vuelve a Equipo. */
  const active: SheetSection = sections.some((section) => section.id === tab) ? tab : 'equipment';
  /**
   * Rangos: cuantos hay y en que clave del perfil se guardan.
   *
   * Las dos cosas las declara la plantilla (sus `declaradas.requires` y el
   * dataset), no un `7` de botones. `rankGuardado` vale `undefined` si el perfil
   * no trae la clave, y entonces el panel no ofrece escribirla.
   */
  const rankKey = rankKeyOf(template);
  const rankPlan = rankPlanOf(
    template,
    codexContent,
    templateProfile?.assetKey ?? templateProfile?.id,
  );
  const rankGuardado = typeof profileBase[rankKey] === 'number' ? profileBase[rankKey] : undefined;
  const openSlotDef = template.slots.find((slot) => slot.id === openSlot);
  /**
   * Una pieza solo vale si el perfil cumple sus `requires`.
   *
   * Sin esto, el selector de arma ofrecia espadas, lanzas y arcos a un catalizador:
   * filtraba solo por ranura. `requires` es contrato (`{ wt_sword: 1 }`) y los flags
   * viven en el `base` hidratado del perfil, asi que la comprobacion es generica.
   */
  const baseDelPerfil = profile.base ?? {};
  /**
   * SOLO la ranura de arma filtra por tipo.
   *
   * Una pieza de artefacto tambien declara `requires`, pero significa otra cosa: es
   * un requisito de estadistica ("necesita 60 de CRIT DMG"), y la ficha tiene que
   * OFRECERLA para poder explicar por que no vale. Filtrarla aqui la hacia
   * desaparecer y el aviso nunca se veia. La ranura de arma la declara la plantilla.
   */
  const ranuraDeArma = inventoryRules(template)?.weaponSlot;
  const cumpleRequisitos = (item: (typeof items)[number]): boolean =>
    !ranuraDeArma ||
    openSlotDef?.id !== ranuraDeArma ||
    itemFitsProfile(item, baseDelPerfil);
  const picked = openSlotDef
    ? items.filter(
        (item) =>
          (item.slot === openSlotDef.id || item.slots?.includes(openSlotDef.id)) &&
          cumpleRequisitos(item),
      )
    : [];
  const save = async (next: Equipment) => {
    setOpenSlot(null);
    setSaveError(null);
    try {
      await saveEquipment(next);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : sheetCopy.saveFailed);
    }
  };

  const pick = (slotId: string, itemId: string) => {
    const next: Equipment = { ...equipment };
    if (!itemId) {
      delete next[slotId];
    } else {
      for (const slot of template.slots) {
        if (slot.id !== slotId && next[slot.id] === itemId) delete next[slot.id];
      }
      next[slotId] = itemId;
    }
    void save(next);
  };

  return (
    <div className="mx-auto max-w-[1080px] px-6 pb-20 pt-6 max-[860px]:px-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
        <p className="label-caps m-0">{sheetCopy.eyebrow}</p>
      </div>

      <div role="tablist" aria-label={sheetCopy.tabs.label} className="mt-4 flex gap-5 border-b border-line">
        {sections.map(({ id: key, label }) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={active === key}
            aria-controls={`sheet-panel-${key}`}
            className={cn(
              'border-b-2 pb-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors',
              active === key
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {inventoryForGame !== null && inventoryForGame.length === 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-dashed border-line-strong px-4 py-3">
          <div className="min-w-0">
            <p className="m-0 text-[13px] font-semibold">{sheetCopy.emptyInventoryTitle}</p>
            <p className="m-0 mt-0.5 text-[11.5px] text-muted-foreground">
              {sheetCopy.emptyInventoryBody}
            </p>
          </div>
          <Link
            to={`/optimizer/${id}/inventario`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {sheetCopy.openInventory}
          </Link>
        </div>
      ) : null}

      {active === 'equipment' ? (
        <div
          id="sheet-panel-equipment"
          role="tabpanel"
          aria-label={sheetCopy.tabs.equipment}
          className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]"
        >
          <div className="min-w-0">
            <EquipmentDoll
              template={template}
              profile={profile}
              level={level}
              equipment={equipment}
              itemsById={itemsById}
              openSlot={openSlot}
              disabled={!equipmentReady}
              onOpenSlot={(slotId) => setOpenSlot((current) => (current === slotId ? null : slotId))}
              onOpenPicker={() => setPickerOpen(true)}
              onRemoveAll={() => void save({})}
            />
            {openSlotDef ? (
              <SlotPicker
                template={template}
                slot={openSlotDef}
                items={picked}
                equipment={equipment}
                owners={ownerNames}
                onPick={(itemId) => pick(openSlotDef.id, itemId)}
                onClose={() => setOpenSlot(null)}
              />
            ) : null}
          </div>

          <div className="min-w-0">
            <SheetStats
              template={template}
              profile={profile}
              equipment={equipment}
              itemsById={itemsById}
              evaluation={evaluation}
              evaluating={evaluating}
              error={evaluationError ?? saveError}
            />
            {template.objectives.length === 0 ? (
              <p className="mt-3 text-[11.5px] text-muted-foreground">{sheetCopy.noObjectives}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {active === 'levels' ? (
        <div
          id="sheet-panel-levels"
          role="tabpanel"
          aria-label={sheetCopy.tabs.levels}
          className="mt-4"
        >
          <LevelHistoryPanel
            template={template}
            profile={profile}
            onLevelUp={async (base) => {
              await saveProfileBase(base);
            }}
          />
        </div>
      ) : null}

      {active === 'talents' ? (
        <div
          id="sheet-panel-talents"
          role="tabpanel"
          aria-label={sheetCopy.tabs.talents}
          className="mt-4"
        >
          {talentTrees(template).length === 0 ? (
            <p className="text-[11.5px] text-muted-foreground">{sheetCopy.noTalents}</p>
          ) : (
            <TalentPanel
              template={template}
              selection={skillSelection}
              onChange={(next) => skills.save(next)}
            />
          )}
        </div>
      ) : null}

      {active === 'ranks' ? (
        <div id="sheet-panel-ranks" role="tabpanel" aria-label={sheetCopy.tabs.ranks} className="mt-4">
          {/*
            Escribe en la base del perfil, en la clave que la plantilla declara
            (`leveling.constellationKey`, generica). SOLO si el perfil la trae:
            con un juego que no tiene rangos, este panel no existe; y con un
            perfil que no la declara, `rankGuardado` es `undefined`, el panel no
            pinta el selector y no hay forma de escribir una clave que el motor
            no va a leer.
          */}
          <RanksPanel
            codex={codexContent}
            profileKey={templateProfile?.assetKey ?? templateProfile?.id}
            plan={rankPlan}
            rank={rankGuardado}
            disabled={!profileBaseReady}
            onChange={(next) => void saveProfileBase({ ...profileBase, [rankKey]: next })}
          />
        </div>
      ) : null}

      <CharacterPickerDialog
        template={template}
        currentId={profile.id}
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(next) => {
          setProfileId(next);
          setOpenSlot(null);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
