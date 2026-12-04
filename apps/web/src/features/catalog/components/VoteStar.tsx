import { IconMountain } from '../../../components/icons';
import { cn } from '../../../lib/cn';
import { copy } from '../copy';
import { formatVotes } from '../format';
import type { VoteControl } from '../useVotes';

interface VoteStarProps {
  name: string;
  score: number;
  vote: VoteControl;
  /** En la ficha alcanza para ponerle nombre al control; en la tarjeta no entra. */
  withLabel?: boolean;
  className?: string;
}

/**
 * El voto. En la tarjeta va por encima del enlace que la cubre (z-20), si no el
 * clic abriria el optimizador. Al propio se le pone `aria-disabled` y no
 * `disabled`: un boton deshabilitado no muestra su `title`, y el titulo es lo
 * que explica por que no se puede votar.
 *
 * La montana es la marca: en reposo es contorno y al votar se llena entera en
 * ambar desde el pico, con un brillo tenue alrededor.
 */
export function VoteStar({ name, score, vote, withLabel = false, className }: VoteStarProps) {
  const { state, onToggle, disabled = false } = vote;
  const voted = state === 'voted';
  const blocked = state === 'own' || disabled;
  const label =
    state === 'guest'
      ? copy.card.signInToVote
      : state === 'own'
        ? copy.card.ownVote
        : (voted ? copy.card.unvote : copy.card.vote).replace('{name}', name);

  return (
    <button
      type="button"
      title={label}
      aria-label={`${label} (${score})`}
      aria-pressed={state === 'own' || state === 'guest' ? undefined : voted}
      aria-disabled={blocked ? true : undefined}
      onClick={blocked ? undefined : onToggle}
      className={cn(
        'relative z-20 inline-flex h-8 items-center gap-1.5 rounded-[3px] px-1 font-mono text-[11px] leading-none tabular-nums transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
        voted ? 'text-[oklch(0.88_0.15_85)]' : 'text-muted-foreground hover:text-foreground',
        blocked && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <IconMountain
        filled={voted}
        className={cn(
          'h-[1.5em] w-[1.5em] transition-[filter] duration-300 motion-reduce:transition-none',
          voted && 'drop-shadow-[0_0_3px_currentColor]',
        )}
      />
      <span>{formatVotes(score)}</span>
      {withLabel ? (
        <span className="ml-0.5 text-[0.8em] uppercase tracking-[0.12em]">
          {voted ? copy.card.votedLabel : copy.card.voteLabel}
        </span>
      ) : null}
    </button>
  );
}
