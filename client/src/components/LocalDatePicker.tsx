import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { enUS, ru } from 'date-fns/locale';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { validMaintenanceDate } from '../domain/bike';
import { Button } from './ui/button';
import { Calendar } from './ui/calendar';
import { Label } from './ui/label';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import './LocalDateTimePicker.css';

function calendarDate(value: string): Date | undefined {
  if (!validMaintenanceDate(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

function localDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function LocalDatePicker({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const { i18n } = useTranslation();
  const id = useId();
  const language = i18n.resolvedLanguage || 'en';
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => calendarDate(value) ?? new Date());
  const selected = calendarDate(value);

  useEffect(() => {
    const next = calendarDate(value);
    if (next) setMonth(next);
  }, [value]);

  const formatted = selected?.toLocaleDateString(language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <>
      <Label htmlFor={id} id={`${id}-label`}>
        {label}
      </Label>
      <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            className="local-date-picker"
            aria-labelledby={`${id}-label`}
            disabled={disabled}
            title={formatted || label}
          >
            <CalendarDays size={16} aria-hidden="true" />
            <span
              className={formatted ? 'local-date-picker-value' : 'local-date-picker-placeholder'}
            >
              {formatted || label}
            </span>
            <ChevronDown size={16} aria-hidden="true" className="local-date-picker-chevron" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          className="local-date-picker-popover w-auto p-0"
          align="start"
          sideOffset={6}
        >
          <Calendar
            mode="single"
            locale={language.startsWith('ru') ? ru : enUS}
            captionLayout="label"
            className="p-2"
            classNames={{
              months: 'relative flex flex-col gap-2',
              month: 'flex w-full flex-col gap-2',
              week: 'mt-1 flex w-full',
            }}
            month={month}
            onMonthChange={setMonth}
            selected={selected}
            onSelect={(date) => {
              if (!date) return;
              const next = localDate(date);
              if (!validMaintenanceDate(next)) return;
              onChange(next);
              setOpen(false);
            }}
            disabled={(date) => !validMaintenanceDate(localDate(date))}
          />
        </PopoverContent>
      </Popover>
    </>
  );
}
