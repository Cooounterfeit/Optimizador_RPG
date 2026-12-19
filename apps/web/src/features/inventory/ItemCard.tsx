import type { GameTemplate, Item, StatDef } from '@zenith/shared-types';
import { formatModifier, modifierPointer } from '@zenith/shared-types';

import { cn } from '../../lib/cn';
import { itemIconUrls } from '../../lib/images';
import { inventoryCopy } from './copy';
import { ItemGlyph } from './ItemGlyph';

interface ItemCardProps {
  template: GameTemplate;
  item: Item;
  /** Marca visual de "elegida" en un selector. */
  selected?: boolean;
  /** Sustituye al contenido del pie (un checkbox, un boton). */
  footer?: React.ReactNode;
  /**
   * Personaje que la lleva puesta. Se ensena para poder decidir con la
   * informacion delante: quitarle una pieza a alguien no puede ser invisible.
   */
  ownerName?: string;
  onClick?: () => void;
  className?: string;
}

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

const formatValue = (value: number, stat: StatDef | undefined): string => {
  const formatted = numberFormat.format(value);
  if (stat?.aggregate === 'multiply') return `×${formatted}`;
  return `${formatted}${stat?.unit === 'percent' ? '%' : ''}`;
};

/**
 * Una pieza como carta, no como fila.
 *
 * Es la pieza en una rejilla: icono, rareza, set, nivel y sus numeros. El
 * detalle largo (descripcion del set, pasiva del arma, constelaciones) NO va
 * aqui: sale del codex y se muestra aparte, para que la carta no se convierta
 * en un parrafo que no cabe en una rejilla.
 *
 * No reutiliza `ItemHoverCard` porque no es lo mismo: aquella flota sobre un
 * ancla y desaparece; esta es contenido de la pagina y se puede pulsar.
 */
export function ItemCard({
  template,
  item,
  selected = false,
  footer,
  ownerName,
  onClick,
  className,
}: ItemCardProps) {
  const set = item.setId ? template.sets.find((entry) => entry.id === item.setId) : undefined;
  const modifierDefinitions = modifierPointer(template);
  const appliedModifiers = modifierDefinitions ? (item.modifiers ?? []) : [];

  /** Los dos stats con mas peso, que es lo que se mira de un vistazo. */
  const destacados = Object.entries(item.stats)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 2);

  const statName = (statId: string) =>
    template.stats.find((stat) => stat.id === statId)?.name ?? statId;

  const cuerpo = (
    <>
      <div className="flex items-start gap-2.5">
        <ItemGlyph
          name={item.name}
          rarity={item.rarity}
          sources={itemIconUrls(template.assets, item)}
          className="h-12 w-12 shrink-0 text-[11px]"
        />
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[12.5px] font-semibold leading-snug" title={item.name}>
            {item.name}
          </p>
          <p className="m-0 mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
            {[
              set?.name ?? inventoryCopy.noSet,
              item.level === undefined ? null : inventoryCopy.level(item.level),
              item.rarity === undefined ? null : `${item.rarity}★`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {ownerName ? (
            <p className="m-0 mt-0.5 truncate">
              <span className="rounded-[2px] border border-line px-1 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                Equipped by {ownerName}
              </span>
            </p>
          ) : null}
          {appliedModifiers.length > 0 ? (
            <p className="m-0 mt-0.5 truncate font-mono text-[9px] text-muted-foreground">
              {appliedModifiers
                .map((applied) => formatModifier(modifierDefinitions!, applied))
                .join(' · ')}
            </p>
          ) : null}
        </div>
      </div>

      {destacados.length > 0 ? (
        <ul className="m-0 mt-2 list-none space-y-0.5 p-0">
          {destacados.map(([statId, value]) => (
            <li key={statId} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-[10.5px] text-muted-foreground">
                {statName(statId)}
              </span>
              <span className="shrink-0 font-mono text-[10.5px] tabular-nums">
                {formatValue(
                  value,
                  template.stats.find((stat) => stat.id === statId),
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {footer ? <div className="mt-2">{footer}</div> : null}
    </>
  );

  const clases = cn(
    'rounded-[2px] border bg-surface p-2.5 text-left transition-colors',
    selected ? 'border-line-strong' : 'border-line',
    onClick ? 'cursor-pointer hover:border-line-strong hover:bg-raised' : undefined,
    className,
  );

  if (!onClick) return <div className={clases}>{cuerpo}</div>;

  return (
    <button type="button" onClick={onClick} className={clases} aria-pressed={selected}>
      {cuerpo}
    </button>
  );
}
