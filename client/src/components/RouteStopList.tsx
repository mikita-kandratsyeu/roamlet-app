import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from './ui/badge';
import { formatNumber } from '../i18n';

const SUMMARY_THRESHOLD = 10;

export function RouteStopList({
  count,
  startName,
  finishName,
  directSections = 0,
  revealToken = 0,
  revealStopId = null,
  forceOpen = false,
  children,
}: {
  count: number;
  startName: string;
  finishName: string;
  directSections?: number;
  revealToken?: number;
  revealStopId?: string | null;
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [explicit, setExplicit] = useState<'open' | 'closed' | null>(null);
  const [previousCount, setPreviousCount] = useState(count);
  const appliedReveal = useRef(revealToken);
  const root = useRef<HTMLDivElement>(null);
  if (count !== previousCount) {
    setPreviousCount(count);
    if (previousCount <= SUMMARY_THRESHOLD && count > SUMMARY_THRESHOLD && explicit === null)
      setExplicit('open');
  }
  const summarized = count > SUMMARY_THRESHOLD;
  const expanded = !summarized || forceOpen || explicit === 'open';

  useEffect(() => {
    if (revealToken === appliedReveal.current) return;
    setExplicit('open');
  }, [revealToken]);

  useEffect(() => {
    if (revealToken === appliedReveal.current || !expanded) return;
    appliedReveal.current = revealToken;
    const item = [...(root.current?.querySelectorAll<HTMLElement>('[data-stop-id]') ?? [])].find(
      (element) => element.dataset.stopId === revealStopId,
    );
    item?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  }, [revealToken, expanded, revealStopId]);

  return (
    <div className="stop-list" ref={root}>
      {summarized && (
        <button
          type="button"
          className="stop-list-summary"
          aria-expanded={expanded}
          onClick={() => setExplicit(expanded ? 'closed' : 'open')}
        >
          <Badge className="stop-badge" aria-hidden="true">
            {formatNumber(count)}
          </Badge>
          <span className="stop-list-summary-copy">
            <strong>{t('{{count}} stops', { count: formatNumber(count) })}</strong>
            <span className="stop-list-summary-ends">
              {startName} → {finishName}
            </span>
            {directSections > 0 && (
              <span className="stop-list-summary-direct">
                {t('{{count}} direct sections', { count: formatNumber(directSections) })}
              </span>
            )}
          </span>
          <span className="disclosure-toggle" aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </button>
      )}
      {expanded ? children : null}
    </div>
  );
}
