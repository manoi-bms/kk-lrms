// The parts every form in the bed drawer and its entry dialogs is made of: one
// title bar, one kind of section, one kind of field, one set of buttons.
'use client';

import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BeDateInput, BeTimeInput, _isoToBE } from './BeDateTimeInputs';

export const FORM_INPUT =
  'h-11 w-full rounded-lg border border-border bg-surface-card px-3 text-body text-ink outline-none transition-colors hover:border-brand/40 focus:border-brand focus:ring-2 focus:ring-brand/20';

const BUTTON_TONE = {
  primary: 'border-brand bg-brand text-white hover:bg-brand-strong',
  quiet: 'border-border bg-surface-card text-ink hover:border-brand/40 hover:text-brand',
  danger: 'border-danger/40 bg-surface-card text-danger-text hover:bg-danger-tint',
  confirm: 'border-danger bg-danger text-white hover:bg-danger/90',
} as const;

export function FormButton({
  tone = 'quiet',
  small = false,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: keyof typeof BUTTON_TONE;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border text-label font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40',
        small ? 'h-8 px-3' : 'h-10 px-4',
        BUTTON_TONE[tone],
        className,
      )}
    />
  );
}

export function AddButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <FormButton tone="primary" {...props}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      {children}
    </FormButton>
  );
}

/** A tab's name, how many records it holds, and its main action. */
export function TabTitle({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-title text-ink">{title}</h2>
        {note && <span className="text-label text-ink-muted">{note}</span>}
      </div>
      {children}
    </div>
  );
}

/** Read first, edit on request: edit, or cancel and save. */
export function EditActions({
  editing,
  saving,
  onEdit,
  onCancel,
  onSave,
}: {
  editing: boolean;
  saving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return editing ? (
    <SaveActions saving={saving} onCancel={onCancel} onSave={onSave} />
  ) : (
    <FormButton onClick={onEdit}>แก้ไข</FormButton>
  );
}

export function SaveActions({
  saving,
  onCancel,
  onSave,
  blocked,
}: {
  saving: boolean;
  onCancel: () => void;
  /** Omit inside a <form>: the button then submits it. */
  onSave?: () => void;
  /** Why saving is not possible yet. */
  blocked?: string;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      {blocked && <span className="text-label text-ink-muted">{blocked}</span>}
      <FormButton onClick={onCancel} disabled={saving}>
        ยกเลิก
      </FormButton>
      <FormButton
        tone="primary"
        type={onSave ? 'button' : 'submit'}
        onClick={onSave}
        disabled={saving || !!blocked}
        className="px-6"
      >
        {saving ? 'กำลังบันทึก…' : 'บันทึก'}
      </FormButton>
    </div>
  );
}

/** Edit and delete at the end of a table row. */
export function RowActions({
  onEdit,
  onDelete,
  editDisabled,
  deleteDisabled,
}: {
  onEdit: () => void;
  onDelete: () => void;
  editDisabled: boolean;
  deleteDisabled: boolean;
}) {
  return (
    <div className="flex justify-end gap-2">
      <FormButton small onClick={onEdit} disabled={editDisabled}>
        แก้ไข
      </FormButton>
      <FormButton small tone="danger" onClick={onDelete} disabled={deleteDisabled}>
        ลบ
      </FormButton>
    </div>
  );
}

/** The records of one tab. `end` lines a column up on the right. */
export function RecordTable({
  columns,
  children,
}: {
  columns: ReadonlyArray<{ label: string; end?: boolean }>;
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body">
        <thead>
          <tr className="border-b border-border text-left text-label text-ink-muted">
            {columns.map(({ label, end }) => (
              <th
                key={label}
                className={cn('py-2 pr-4 font-normal last:pr-0', end && 'text-right')}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border [&>tr:last-child]:border-b-0 [&>tr>td]:py-3 [&>tr>td]:pr-4 [&>tr>td:last-child]:pr-0">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="rounded-xl bg-danger-tint px-4 py-3 text-label font-semibold text-danger-text"
    >
      {children}
    </div>
  );
}

export function FormNotice({
  tone = 'brand',
  children,
}: {
  tone?: 'brand' | 'ok' | 'warn';
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      className={cn(
        'rounded-xl px-4 py-3 text-label',
        tone === 'brand' && 'bg-brand-soft text-ink',
        tone === 'ok' && 'bg-ok-tint text-ok-text',
        tone === 'warn' && 'bg-warn-tint text-warn-text',
      )}
    >
      {children}
    </div>
  );
}

/** Nothing recorded yet, and what to press to record the first one. */
export function NoRecords({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-muted px-6 py-10 text-center text-label text-ink-muted">
      <p className="text-body-lg font-semibold text-ink">ไม่พบข้อมูล</p>
      <p className="mt-1">{children}</p>
    </div>
  );
}

/** Why a tab has nothing to show yet; null once its data is in. */
export function TabStatus({ hasSession, error }: { hasSession: boolean; error?: Error | null }) {
  if (!hasSession) {
    return (
      <div className="p-4 text-label text-ink-muted">
        ไม่พร้อมใช้งาน เพราะยังไม่ได้เชื่อมต่อ HOSxP ให้เปิดระบบนี้จาก HOSxP อีกครั้ง
      </div>
    );
  }
  if (error) {
    return (
      <div className="p-4">
        <FormError>
          โหลดไม่สำเร็จ ตรวจสอบการเชื่อมต่อ HOSxP แล้วเปิดแท็บนี้อีกครั้ง (รายละเอียด: {error.message})
        </FormError>
      </div>
    );
  }
  return <div className="p-4 text-label text-ink-muted">กำลังโหลด…</div>;
}

const SECTION_COLS = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';

export interface FormSectionProps {
  title: string;
  /** Tailwind grid-cols classes for the fields. */
  cols?: string;
  note?: ReactNode;
  children: ReactNode;
}

export function FormSection({ title, cols = SECTION_COLS, note, children }: FormSectionProps) {
  return (
    <section className="border-t border-border pt-4">
      <h3 className="text-body-lg font-semibold text-ink">{title}</h3>
      {note && <p className="text-label text-ink-muted">{note}</p>}
      <div className={cn('mt-3 grid gap-x-4 gap-y-4', cols)}>{children}</div>
    </section>
  );
}

/** A section that starts folded. Its fields stay mounted, so a value typed
 *  before folding is still saved. */
export function FoldedSection({
  title,
  cols = SECTION_COLS,
  note,
  defaultOpen = false,
  children,
}: FormSectionProps & { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-t border-border pt-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-body-lg font-semibold text-ink outline-none hover:text-brand focus-visible:ring-2 focus-visible:ring-brand"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            'h-4 w-4 shrink-0 text-ink-muted transition-transform',
            open && 'rotate-90',
          )}
        />
        {title}
        {note && <span className="text-label font-normal text-ink-muted">{note}</span>}
      </button>
      <div className={cn('mt-2 grid gap-x-4 gap-y-4 pb-2', cols, !open && 'hidden')}>
        {children}
      </div>
    </section>
  );
}

export function FieldLabel({
  htmlFor,
  hint,
  required,
  children,
}: {
  htmlFor?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
}) {
  const className = 'flex items-baseline gap-2 text-label text-ink-muted';
  const body = (
    <>
      <span>{children}</span>
      {required && <span className="text-danger-text">จำเป็น</span>}
      {hint && <span className="text-caption">{hint}</span>}
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {body}
    </label>
  ) : (
    <span className={className}>{body}</span>
  );
}

/** One bare input, for forms that place their own labels. */
export function FormInput({
  ariaLabel,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  ariaLabel: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: 'text' | 'number' | 'date' | 'time';
}) {
  const numeric = type === 'number' || type === 'time' ? 'font-semibold tabular-nums' : '';
  const className = cn(FORM_INPUT, numeric);
  if (type === 'date') {
    return (
      <BeDateInput aria-label={ariaLabel} value={value} onChange={onChange} className={className} />
    );
  }
  if (type === 'time') {
    return (
      <BeTimeInput aria-label={ariaLabel} value={value} onChange={onChange} className={className} />
    );
  }
  return (
    <input
      type="text"
      inputMode={type === 'number' ? 'numeric' : undefined}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
}

export interface FormFieldProps {
  label: string;
  /** The HOSxP column, for assistive tech and tests; the label is what is read on screen. */
  ariaLabel?: string;
  value: string;
  onChange?: (v: string) => void;
  type?: 'text' | 'date' | 'time' | 'number';
  hint?: string;
  readOnly?: boolean;
  options?: ReadonlyArray<{ value: string; label: string }>;
}

/** Shows the value as text until the form is being edited. */
export function FormField({
  label,
  ariaLabel = label,
  value,
  onChange,
  type = 'text',
  hint,
  readOnly,
  options,
}: FormFieldProps) {
  const numeric = type === 'number' || type === 'time' ? 'font-semibold tabular-nums' : '';
  if (readOnly) {
    const shown =
      (options ? options.find((o) => o.value === value)?.label : undefined) ??
      (type === 'date' ? _isoToBE(value) : value);
    return (
      <div>
        <FieldLabel hint={value ? hint : undefined}>{label}</FieldLabel>
        <div
          className={cn(
            'text-body-lg',
            shown ? cn('font-semibold text-ink', numeric) : 'text-ink-muted',
          )}
        >
          {shown || '—'}
        </div>
      </div>
    );
  }
  const change = (v: string) => onChange?.(v);
  return (
    <div className="flex flex-col gap-1">
      <FieldLabel hint={hint}>{label}</FieldLabel>
      {options ? (
        <select
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => change(e.target.value)}
          className={FORM_INPUT}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <FormInput ariaLabel={ariaLabel} value={value} onChange={change} type={type} />
      )}
    </div>
  );
}
