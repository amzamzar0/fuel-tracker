import type { Tank } from '../../domain/mpg';
import { formatMpg } from '../../domain/units';

/** The small coloured label showing a tank's MPG and how trustworthy it is. */
export function TankBadge({ tank }: { tank: Tank }) {
  switch (tank.status) {
    case 'confirmed':
      return <span class="badge good">{formatMpg(tank.mpg!)} mpg</span>;
    case 'estimated':
      return tank.mpg != null ? (
        <span class="badge warn" title={tank.warnings.join(' ')}>
          Est. {formatMpg(tank.mpg)} mpg
        </span>
      ) : (
        <span class="badge warn">Estimated</span>
      );
    case 'not-calculable':
      return (
        <span class="badge warn" title={tank.warnings.join(' ')}>
          No MPG
        </span>
      );
    case 'in-progress':
      return <span class="badge muted">In progress</span>;
    case 'baseline':
      return <span class="badge muted">Starting point</span>;
  }
}
