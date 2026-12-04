import type { ControlProps } from '../context';
import { cx } from '../ui';

export function TextControl({ id, field, value, onChange }: ControlProps<string>) {
  return (
    <input
      id={id}
      className="lme-input"
      type="text"
      value={typeof value === 'string' ? value : value == null ? '' : String(value)}
      placeholder={field.placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function TextareaControl({ id, field, value, onChange }: ControlProps<string>) {
  return (
    <textarea
      id={id}
      className="lme-input lme-textarea"
      rows={4}
      value={typeof value === 'string' ? value : ''}
      placeholder={field.placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function CodeControl({ id, field, value, onChange }: ControlProps<string>) {
  return (
    <textarea
      id={id}
      className="lme-input lme-textarea lme-code"
      rows={8}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      value={typeof value === 'string' ? value : ''}
      placeholder={field.placeholder}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        // Tab indents instead of leaving the field; Escape then Tab leaves it.
        if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        const area = event.currentTarget;
        const { selectionStart, selectionEnd } = area;
        area.setRangeText('  ', selectionStart, selectionEnd, 'end');
        onChange(area.value);
      }}
    />
  );
}

function clamp(value: number, min?: number, max?: number): number {
  let next = value;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return next;
}

export function NumberControl({ id, field, value, onChange }: ControlProps<number>) {
  return (
    <span className="lme-number">
      <input
        id={id}
        className="lme-input"
        type="number"
        inputMode="decimal"
        value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
        min={field.min}
        max={field.max}
        step={field.step}
        placeholder={field.placeholder}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === '') return onChange(undefined);
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        onBlur={(event) => {
          const parsed = Number(event.target.value);
          if (event.target.value !== '' && Number.isFinite(parsed)) {
            const clamped = clamp(parsed, field.min, field.max);
            if (clamped !== parsed) onChange(clamped);
          }
        }}
      />
      {field.unit ? <span className="lme-number__unit">{field.unit}</span> : null}
    </span>
  );
}

export function SliderControl({ id, field, value, onChange }: ControlProps<number>) {
  const min = field.min ?? 0;
  const max = field.max ?? 100;
  const step = field.step ?? 1;
  const current = typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  return (
    <span className="lme-slider">
      <input
        id={id}
        className="lme-slider__range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={current ?? (typeof field.default === 'number' ? field.default : min)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <input
        className="lme-input lme-slider__number"
        type="number"
        aria-label={`${field.label ?? 'Value'} as a number${field.unit ? ` (${field.unit})` : ''}`}
        min={min}
        max={max}
        step={step}
        value={current ?? ''}
        onChange={(event) => {
          if (event.target.value === '') return onChange(undefined);
          const parsed = Number(event.target.value);
          if (Number.isFinite(parsed)) onChange(clamp(parsed, min, max));
        }}
      />
      {field.unit ? <span className="lme-number__unit">{field.unit}</span> : null}
    </span>
  );
}

export function SelectControl({ id, field, value, onChange }: ControlProps<string | number | boolean>) {
  const options = field.options ?? [];
  const at = options.findIndex((option) => option.value === value);
  return (
    <select
      id={id}
      className="lme-input lme-select"
      value={at >= 0 ? String(at) : ''}
      onChange={(event) => {
        const option = options[Number(event.target.value)];
        onChange(event.target.value === '' || !option ? undefined : option.value);
      }}
    >
      {at < 0 ? <option value="">{field.placeholder ?? 'Choose…'}</option> : null}
      {options.map((option, index) => (
        <option key={index} value={String(index)}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function ToggleControl({ id, value, onChange }: ControlProps<boolean>) {
  const on = value === true;
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={on}
      className={cx('lme-switch', on && 'lme-is-on')}
      onClick={() => onChange(!on)}
    >
      <span className="lme-switch__thumb" aria-hidden="true" />
    </button>
  );
}
