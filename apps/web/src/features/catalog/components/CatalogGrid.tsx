import type { CatalogOptimizer } from '../types';
import type { VoteControl } from '../useVotes';
import { OptimizerCard } from './OptimizerCard';

interface CatalogGridProps {
  optimizers: CatalogOptimizer[];
  ranks: Map<string, number>;
  voteFor?: (optimizer: CatalogOptimizer) => VoteControl | undefined;
}

export function CatalogGrid({ optimizers, ranks, voteFor }: CatalogGridProps) {
  return (
    <div className="catalog-grid">
      {optimizers.map((optimizer, index) => (
        <OptimizerCard
          key={optimizer.id}
          optimizer={optimizer}
          rank={ranks.get(optimizer.id)}
          index={index}
          vote={voteFor?.(optimizer)}
        />
      ))}
    </div>
  );
}
