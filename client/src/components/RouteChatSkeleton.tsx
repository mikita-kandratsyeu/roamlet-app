import { useTranslation } from 'react-i18next';
import { Skeleton } from './ui/skeleton';

export function RouteChatSkeleton() {
  const { t } = useTranslation();

  return (
    <div className="route-chat motion-reduce:[&_[data-slot=skeleton]]:animate-none" role="status">
      <span className="sr-only">{t('Loading route chat…')}</span>
      <div className="route-chat-header mobile-sheet-header" aria-hidden="true">
        <div className="flex min-w-0 flex-1 items-center gap-2 max-[700px]:min-h-[72px] max-[700px]:ps-4">
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-3 w-28 max-w-full" />
            <Skeleton className="h-2 w-20 max-w-full" />
          </div>
          <Skeleton className="size-8 shrink-0" />
        </div>
      </div>
      <div className="route-chat-thread" aria-hidden="true">
        <div className="route-chat-scroll">
          <div className="grid gap-2 rounded-xl border bg-card p-3">
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-2.5 w-4/5" />
          </div>
          <div className="mt-3 grid gap-2">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-4/5 rounded-lg" />
          </div>
        </div>
      </div>
      <div className="route-chat-compose" aria-hidden="true">
        <div className="flex items-end gap-2 rounded-xl border bg-card p-2">
          <Skeleton className="h-3 w-2/5 self-center" />
          <Skeleton className="ms-auto size-9 shrink-0 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
