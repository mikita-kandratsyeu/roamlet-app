import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { routeSurfaceLabels } from '../domain/routeSurface';
import type { SurfaceBreakdown } from '../domain/types';
import { formatNumber } from '../i18n';

export function RouteSurfaceBreakdown({
  breakdown,
  distance,
}: {
  breakdown: SurfaceBreakdown;
  distance: number;
}) {
  const { t } = useTranslation();
  const rows = routeSurfaceLabels.flatMap((label, code) => {
    const metres = breakdown[code] ?? 0;
    return code === 0 || metres > 0 ? [{ label, metres }] : [];
  });
  return (
    <details className="statistics-details planner-disclosure">
      <summary className="section-heading">
        <span>{t('Route surface breakdown')}</span>
        <span className="disclosure-toggle" aria-hidden="true">
          <ChevronDown size={18} />
        </span>
      </summary>
      <dl className="m-0 grid gap-y-2 px-3 pb-2">
        {rows.map(({ label, metres }) => (
          <div className="flex justify-between gap-2" key={label}>
            <dt>{t(label)}</dt>
            <dd className="m-0 tabular-nums">
              {formatNumber(Math.min(1, metres / distance), {
                style: 'percent',
                maximumSignificantDigits: 3,
              })}
            </dd>
          </div>
        ))}
      </dl>
      <p className="fine-print">
        {t('Surface data from OpenRouteService. Coverage may be incomplete.')}
      </p>
    </details>
  );
}
