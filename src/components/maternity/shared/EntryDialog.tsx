// The frame every entry dialog shares, and the field of the two that record an
// observation.
'use client';

import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { BeDateInput, BeDateTimeInput, BeTimeInput } from './BeDateTimeInputs';
import { ChipRow, type ChipTone } from './DraggableChips';
import { FORM_INPUT, FieldLabel, FormButton, FormError, SaveActions } from './DrawerForm';

export interface EntryDialogProps {
  open: boolean;
  title: string;
  /** Shown beside the title. */
  status?: ReactNode;
  saving: boolean;
  /** Something to fix in the form, or why the last save or delete failed. */
  error: ReactNode;
  onSubmit: () => void;
  /** Why saving is not possible yet. */
  blocked?: string;
  /** Off for a form whose text boxes search: Enter there means search. */
  enterSaves?: boolean;
  onCancel: () => void;
  /** Omit while adding: there is nothing to delete yet. */
  onDelete?: () => void;
  /** More actions, left of cancel and save. */
  actions?: ReactNode;
  children: ReactNode;
}

export function EntryDialog({
  open,
  title,
  status,
  saving,
  error,
  onSubmit,
  blocked,
  enterSaves = true,
  onCancel,
  onDelete,
  actions,
  children,
}: EntryDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        className="max-h-[92dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-5xl"
        showCloseButton={false}
      >
        <DialogHeader className="flex-row flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-border px-5 py-4">
          <DialogTitle className="text-title text-ink">{title}</DialogTitle>
          {status}
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          onKeyDown={(e) => {
            if (!enterSaves && e.key === 'Enter' && e.target instanceof HTMLInputElement) {
              e.preventDefault();
            }
          }}
          className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]"
        >
          <div className="space-y-5 overflow-y-auto px-5 pb-6 [&>section:first-child]:border-t-0">
            {children}
          </div>
          {/* The message sits with the buttons, in view however far the form is scrolled. */}
          <div className="space-y-3 border-t border-border bg-surface-card px-5 py-3">
            <FormError>{error}</FormError>
            <div className="flex flex-wrap items-center gap-2">
              {actions}
              {onDelete && (
                <FormButton tone="danger" onClick={onDelete} disabled={saving}>
                  ลบ
                </FormButton>
              )}
              <div className="ml-auto">
                <SaveActions saving={saving} onCancel={onCancel} blocked={blocked} />
              </div>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface EntryFieldProps {
  /** The HOSxP column, for assistive tech and tests; the label is what is read on screen. */
  name: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'int' | 'float' | 'text' | 'textarea' | 'date' | 'time' | 'datetime';
  /** Stored values; an object gives a value its words on screen. */
  options?: ReadonlyArray<string | { value: string; label: string }>;
  wide?: boolean;
  abnormal?: boolean;
  /** Common values under the input: tap to take one, drag sideways to adjust it. */
  chips?: ReadonlyArray<{ value: string; label: string; tone?: ChipTone }>;
  /** The limits a drag stops at. Needed for numeric chips. */
  chipRange?: { min: number; max: number };
}

export function EntryField({
  name,
  label,
  hint,
  value,
  onChange,
  type = 'int',
  options,
  wide,
  abnormal,
  chips,
  chipRange,
}: EntryFieldProps) {
  const id = `entry-${name}`;
  const className = cn(
    FORM_INPUT,
    (type === 'int' || type === 'float') && 'font-semibold tabular-nums',
    abnormal &&
      'border-danger bg-danger-tint text-danger-text hover:border-danger focus:border-danger focus:ring-danger/30',
  );
  const shared = { id, 'aria-label': name, value, className };
  return (
    <div className={cn('flex flex-col gap-1', wide && 'col-span-full')}>
      <div className="flex items-baseline justify-between gap-2">
        <FieldLabel htmlFor={id} hint={hint}>
          {label}
        </FieldLabel>
        {abnormal && (
          <span
            data-testid={`abnormal-${name}`}
            className="text-label font-semibold text-danger-text"
          >
            ผิดปกติ
          </span>
        )}
      </div>
      {options ? (
        <select {...shared} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => {
            const option = typeof o === 'string' ? { value: o, label: o || '—' } : o;
            return (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            );
          })}
        </select>
      ) : type === 'textarea' ? (
        <textarea
          {...shared}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          className={cn(className, 'h-auto py-2 leading-relaxed')}
        />
      ) : type === 'date' ? (
        <BeDateInput {...shared} onChange={onChange} />
      ) : type === 'time' ? (
        <BeTimeInput {...shared} onChange={onChange} />
      ) : type === 'datetime' ? (
        <BeDateTimeInput {...shared} onChange={onChange} />
      ) : (
        <input
          {...shared}
          type="text"
          inputMode={type === 'text' ? 'text' : type === 'float' ? 'decimal' : 'numeric'}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {chips && chips.length > 0 && (
        <ChipRow
          ariaLabel={`${name} quick picks`}
          options={chips}
          selected={value}
          onPick={onChange}
          step={type === 'float' ? 0.1 : 1}
          isFloat={type === 'float'}
          range={chipRange}
        />
      )}
    </div>
  );
}
