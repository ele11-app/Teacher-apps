import type { ReactNode } from 'react';

export const inputCls =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-[15px] text-stone-900 shadow-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-200 placeholder:text-stone-400';

export function Card(props: {
  step?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white/90 p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {props.step && (
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-amber-300">
              {props.step}
            </span>
          )}
          <div>
            <h2 className="text-lg font-semibold text-navy">{props.title}</h2>
            {props.subtitle && (
              <p className="mt-0.5 text-sm text-stone-500">{props.subtitle}</p>
            )}
          </div>
        </div>
        {props.aside}
      </div>
      <div className="space-y-4">{props.children}</div>
    </section>
  );
}

export function Field(props: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={props.className}>
      <label
        htmlFor={props.htmlFor}
        className="mb-1 block text-sm font-medium text-stone-700"
      >
        {props.label}
        {props.required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      {props.children}
      {props.hint && (
        <p className="mt-1 text-xs text-stone-500">{props.hint}</p>
      )}
    </div>
  );
}

export function Chips(props: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  label?: string;
}) {
  const toggle = (o: string) => {
    props.onChange(
      props.value.includes(o)
        ? props.value.filter(x => x !== o)
        : [...props.value, o]
    );
  };
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={props.label}>
      {props.options.map(o => {
        const on = props.value.includes(o);
        return (
          <button
            type="button"
            key={o}
            aria-pressed={on}
            onClick={() => toggle(o)}
            className={
              'rounded-full border px-3 py-1.5 text-sm transition ' +
              (on
                ? 'border-navy bg-navy text-white'
                : 'border-stone-300 bg-white text-stone-700 hover:border-amber-400 hover:bg-amber-50')
            }
          >
            {on ? '✓ ' : ''}
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function Segmented<T extends string>(props: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div
      className="grid gap-2"
      style={{
        gridTemplateColumns:
          'repeat(' + props.options.length + ', minmax(0, 1fr))',
      }}
      role="radiogroup"
      aria-label={props.label}
    >
      {props.options.map(o => {
        const on = o.value === props.value;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={on}
            key={o.value}
            onClick={() => props.onChange(o.value)}
            className={
              'rounded-xl border px-3 py-2.5 text-left transition ' +
              (on
                ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-200'
                : 'border-stone-300 bg-white hover:border-amber-400')
            }
          >
            <span
              className={
                'block text-sm font-semibold ' +
                (on ? 'text-navy' : 'text-stone-800')
              }
            >
              {o.label}
            </span>
            {o.hint && (
              <span className="mt-0.5 block text-xs text-stone-500">
                {o.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Spinner(props: { className?: string }) {
  return (
    <span
      className={
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ' +
        (props.className || '')
      }
      aria-hidden="true"
    />
  );
}

export function Notice(props: {
  tone?: 'info' | 'warn' | 'error';
  children: ReactNode;
}) {
  const tone = props.tone || 'info';
  const cls =
    tone === 'error'
      ? 'border-red-300 bg-red-50 text-red-800'
      : tone === 'warn'
        ? 'border-amber-300 bg-amber-50 text-amber-900'
        : 'border-sky-200 bg-sky-50 text-sky-900';
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={'rounded-xl border px-4 py-3 text-sm ' + cls}
    >
      {props.children}
    </div>
  );
}
