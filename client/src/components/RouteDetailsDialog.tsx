import type { RefObject } from 'react';
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';

export function RouteDetailsDialog({
  name,
  description,
  nameInputRef,
  busy,
  onNameChange,
  onDescriptionChange,
  onClose,
  onSave,
  libraryDetails,
}: {
  name: string;
  description: string;
  nameInputRef: RefObject<HTMLInputElement | null>;
  busy: boolean;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
  libraryDetails?: {
    tags: string;
    favorite: boolean;
    onTagsChange: (value: string) => void;
    onFavoriteChange: (value: boolean) => void;
  };
}) {
  const { t } = useTranslation();
  const title = t(libraryDetails ? 'Edit route details' : 'Save your adventure');
  const canSave = !busy && !!name.trim();
  const fieldsDisabled = busy && !!libraryDetails;

  return (
    <Dialog
      title={title}
      description={
        libraryDetails ? undefined : t('Keep it on this device. Give it a name you’ll remember.')
      }
      initialFocusRef={nameInputRef}
      contentClassName="route-details-dialog"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        aria-label={title}
        aria-busy={busy}
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) onSave();
        }}
      >
        <Label>
          {t('Route name')}
          <Input
            ref={nameInputRef}
            required
            maxLength={120}
            value={name}
            disabled={fieldsDisabled}
            placeholder={t('Sunday’s scenic escape')}
            onChange={(event) => onNameChange(event.currentTarget.value)}
          />
        </Label>
        <Label>
          <span>
            {t('Description')}{' '}
            <span aria-hidden="true" className="muted text-xs font-normal">
              {t('(optional)')}
            </span>
          </span>
          <Textarea
            maxLength={2000}
            value={description}
            disabled={fieldsDisabled}
            placeholder={t('A note for your future self…')}
            onChange={(event) => onDescriptionChange(event.currentTarget.value)}
          />
        </Label>
        {libraryDetails && (
          <>
            <Label>
              {t('Tags')}
              <Input
                disabled={busy}
                value={libraryDetails.tags}
                onChange={(event) => libraryDetails.onTagsChange(event.currentTarget.value)}
                placeholder={t('Comma-separated tags')}
                maxLength={2000}
              />
            </Label>
            <Button
              variant="outline"
              type="button"
              className="min-h-11 self-start aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary aria-pressed:[&_svg]:fill-current"
              disabled={busy}
              aria-pressed={libraryDetails.favorite}
              onClick={() => libraryDetails.onFavoriteChange(!libraryDetails.favorite)}
            >
              <Star size={16} aria-hidden="true" />
              {t('Favorite')}
            </Button>
          </>
        )}
        <div className="button-row dialog-actions">
          <Button
            variant="outline"
            className="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            {t('Cancel')}
          </Button>
          <Button type="submit" className="primary" disabled={!canSave}>
            {t(libraryDetails ? 'Save changes' : busy ? 'Saving…' : 'Save to library')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
