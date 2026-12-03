import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { enUS, ru } from 'date-fns/locale';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { validDepartureLocal } from '../domain/schedule';
import { Button } from './ui/button';
import { Calendar } from './ui/calendar';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import './LocalDateTimePicker.css';

function calendarDate(value: string): Date | undefined {
  if (!validDepartureLocal(value)) return undefined;
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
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

export function LocalDateTimePicker({
  label,
  timeLabel,
  value = '',
  disabled,
  invalid,
  describedBy,
  onChange,
}: {
  label: string;
  timeLabel: string;
  value?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onChange: (value: string | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const language = i18n.resolvedLanguage || 'en';
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => calendarDate(value) ?? new Date());
  useEffect(() => {
    const selected = calendarDate(value);
    if (selected) setMonth(selected);
  }, [value]);

  const selected = calendarDate(value);
  const time = selected ? value.slice(11) : '';
  const formatted = selected
    ? new Intl.DateTimeFormat(language, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
      }).format(new Date(`${value}:00.000Z`))
    : '';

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
            className="local-date-time-picker"
            aria-labelledby={`${id}-label`}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy ? `${id}-value ${describedBy}` : `${id}-value`}
            disabled={disabled}
            title={formatted || t('Choose a date and time')}
          >
            <CalendarDays size={16} aria-hidden="true" />
            <span
              className={
                formatted ? 'local-date-time-picker-value' : 'local-date-time-picker-placeholder'
              }
              id={`${id}-value`}
            >
              {formatted || t('Choose a date and time')}
            </span>
            <ChevronDown size={16} aria-hidden="true" className="local-date-time-picker-chevron" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          className="local-date-time-picker-popover w-auto p-0"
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
              if (date) onChange(`${localDate(date)}T${time || '09:00'}`);
            }}
            disabled={(date) => date.getFullYear() < 1 || date.getFullYear() > 9999}
          />
          <div className="local-date-time-picker-footer">
            <Label htmlFor={`${id}-time`} className="sr-only">
              {timeLabel}
            </Label>
            <Input
              id={`${id}-time`}
              className="local-date-time-picker-time"
              type="time"
              step={60}
              value={time}
              onChange={(event) => {
                if (event.target.value) {
                  onChange(`${localDate(selected ?? new Date())}T${event.target.value}`);
                }
              }}
            />
            <Button
              type="button"
              variant="ghost"
              className="local-date-time-picker-action"
              onClick={() => {
                const now = new Date();
                const hours = String(now.getHours()).padStart(2, '0');
                const minutes = String(now.getMinutes()).padStart(2, '0');
                onChange(`${localDate(now)}T${hours}:${minutes}`);
              }}
            >
              {t('Now')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="local-date-time-picker-action"
              onClick={() => {
                onChange(undefined);
                setOpen(false);
              }}
            >
              {t('Clear')}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
