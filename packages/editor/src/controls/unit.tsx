import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

/** Units offered by the unit picker. `auto` is a keyword, listed with the units because it is picked the same way. */
export const UNITS = ['px', '%', 'rem', 'em', 'vw', 'vh', 'auto'] as const;
export type Unit = (typeof UNITS)[number];

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/;
const LENGTH = /^(-?(?:\d+\.?\d*|\.\d+))\s*(px|%|rem|em|vw|vh)$/i;

export interface Length {
  number: number;
  unit: Exclude<Unit, 'auto'>;
}

/** A stored style value as number and unit. `null` for keywords and expressions (`auto`, `calc(...)`, `var(...)`). */
export function parseLength(value: string | number | undefined | null): Length | null {
  if (typeof value === 'number') return Number.isFinite(value) ? { number: value, unit: 'px' } : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (NUMBER.test(text)) return { number: Number(text), unit: 'px' };
  const match = LENGTH.exec(text);
  if (!match) return null;
  return { number: Number(match[1]), unit: match[2]!.toLowerCase() as Length['unit'] };
}

const tidy = (value: number): number => Math.round(value * 1000) / 1000;

/** Number and unit to the stored value: px is stored as a plain number, everything else as text. */
export function formatLength(number: number, unit: string): string | number {
  const value = tidy(number);
  if (unit === 'px' || unit === '') return value;
  return `${value}${unit}`;
}

/** The same value as CSS text (`12` becomes `12px`), for controls that store text. */
export function lengthText(value: string | number | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'number') return value === 0 ? '0' : `${value}px`;
  return value;
}

/** The unit a value is in; `custom` for expressions, `''` for no value. */
export function unitOf(value: string | number | undefined | null): Unit | 'custom' | '' {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'string' && value.trim().toLowerCase() === 'auto') return 'auto';
  return parseLength(value)?.unit ?? 'custom';
}

/**
 * What was typed into a size field, to the stored value. A bare number takes
 * `unit`; a number with a unit keeps its own; anything else is kept as typed
 * (`calc(100% - 2rem)`, `var(--gap)`, `auto`). Empty removes the value.
 */
export function parseLengthInput(text: string, unit: string = 'px'): string | number | undefined {
  const value = text.trim();
  if (value === '') return undefined;
  if (NUMBER.test(value)) return formatLength(Number(value), unit === 'auto' || unit === 'custom' ? 'px' : unit);
  const parsed = parseLength(value);
  if (parsed) return formatLength(parsed.number, parsed.unit);
  return value;
}

export interface StepOptions {
  /** Ten times the step. */
  shift?: boolean;
  /** A tenth of the step. */
  alt?: boolean;
  /** Unit to use when the value has none yet. */
  unit?: string;
  /** Number of steps, for scrubbing. Default 1. */
  count?: number;
}

/** The step one arrow key press makes in a unit: whole numbers, except tenths for `rem` and `em`. */
export function baseStep(unit: string): number {
  return unit === 'rem' || unit === 'em' ? 0.1 : 1;
}

/**
 * Steps a size value up or down. Values without a number (empty, `auto`,
 * expressions) start from 0 in the given unit.
 */
export function stepLength(value: string | number | undefined, direction: 1 | -1, options: StepOptions = {}): string | number {
  const parsed = parseLength(value);
  const fallback = options.unit && options.unit !== 'auto' && options.unit !== 'custom' ? options.unit : 'px';
  const unit = parsed?.unit ?? fallback;
  const factor = options.shift ? 10 : options.alt ? 0.1 : 1;
  const next = (parsed?.number ?? 0) + direction * baseStep(unit) * factor * (options.count ?? 1);
  return formatLength(next, unit);
}

/** Changes the unit of a value and keeps its number (`24` to `rem` gives `24rem`). `auto` gives the keyword. */
export function withUnitOf(value: string | number | undefined, unit: string): string | number | undefined {
  if (unit === 'auto') return 'auto';
  const parsed = parseLength(value);
  if (!parsed) return undefined;
  return formatLength(parsed.number, unit);
}

interface ScrubOptions {
  /** The value when the drag starts. */
  read(): string | number | undefined;
  unit?: string;
  onChange(value: string | number): void;
}

/**
 * Drag left and right on a label to change the value ("scrubbing"): one step
 * per two pixels, Shift for bigger steps, Alt for finer ones. A press without
 * movement stays a normal click, so the label still focuses its field.
 */
export function useScrub({ read, unit, onChange }: ScrubOptions): { onPointerDown(event: ReactPointerEvent<HTMLElement>): void } {
  const live = useRef({ read, unit, onChange });
  live.current = { read, unit, onChange };
  return {
    onPointerDown(event) {
      if (event.button !== 0) return;
      const element = event.currentTarget;
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const start = live.current.read();
      let active = false;
      let last = 0;
      const onMove = (move: PointerEvent) => {
        if (move.pointerId !== pointerId) return;
        const distance = move.clientX - startX;
        if (!active) {
          if (Math.abs(distance) < 4) return;
          active = true;
          try {
            element.setPointerCapture(pointerId);
          } catch {
            /* keep going without capture */
          }
          element.setAttribute('data-scrubbing', '');
        }
        move.preventDefault();
        const count = Math.trunc(distance / 2);
        if (count === last) return;
        last = count;
        live.current.onChange(
          stepLength(start, 1, { count, shift: move.shiftKey, alt: move.altKey, unit: live.current.unit }),
        );
      };
      const onUp = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) return;
        element.removeEventListener('pointermove', onMove);
        element.removeEventListener('pointerup', onUp);
        element.removeEventListener('pointercancel', onUp);
        element.removeAttribute('data-scrubbing');
        if (!active) return;
        // The click that ends a scrub must not move the focus into the field.
        const swallow = (click: Event) => {
          click.preventDefault();
          click.stopPropagation();
        };
        element.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => element.removeEventListener('click', swallow, true), 0);
      };
      element.addEventListener('pointermove', onMove);
      element.addEventListener('pointerup', onUp);
      element.addEventListener('pointercancel', onUp);
    },
  };
}

interface UnitInputProps {
  id: string;
  /** Name of the field, for the unit picker's accessible name. */
  label: string;
  value: string | number | undefined;
  /** Shown when there is no value, e.g. the value inherited from a wider breakpoint. */
  placeholder?: string;
  /** Value the arrow keys start from when the field is empty. */
  inherited?: string | number;
  onChange(value: string | number | undefined): void;
}

/**
 * A size field: a number with a unit picker. Typing a unit (`2rem`, `50%`)
 * sets the picker; ArrowUp and ArrowDown step the number (Shift ×10, Alt ×0.1);
 * expressions such as `calc(...)` are kept as typed.
 */
export function UnitInput({ id, label, value, placeholder, inherited, onChange }: UnitInputProps) {
  // What is being typed, so that "1." or "2re" are not rewritten under the cursor.
  const [draft, setDraft] = useState<string | null>(null);
  // The unit picked while the field is still empty.
  const [picked, setPicked] = useState<string | null>(null);
  const parsed = parseLength(value);
  const current = unitOf(value);
  const unit = current || picked || unitOf(inherited) || 'px';
  const shown = draft ?? (parsed ? String(parsed.number) : current === 'auto' ? '' : value === undefined ? '' : String(value));

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.metaKey || event.ctrlKey) return;
    if (current === 'custom') return;
    event.preventDefault();
    setDraft(null);
    const from = parsed ? value : (parseLength(inherited) ? inherited : undefined);
    onChange(stepLength(from, event.key === 'ArrowUp' ? 1 : -1, { shift: event.shiftKey, alt: event.altKey, unit }));
  };

  return (
    <span className="lme-unit">
      <input
        id={id}
        className="lme-input lme-unit__input"
        type="text"
        inputMode="decimal"
        spellCheck={false}
        autoComplete="off"
        value={shown}
        placeholder={current === 'auto' ? 'auto' : placeholder || '–'}
        onChange={(event) => {
          setDraft(event.target.value);
          onChange(parseLengthInput(event.target.value, unit));
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={onKeyDown}
      />
      <select
        className="lme-unit__select"
        aria-label={`Unit for ${label}`}
        title="Unit"
        value={current === 'custom' ? 'custom' : unit}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(null);
          if (next === 'custom') return;
          setPicked(next === 'auto' ? null : next);
          const converted = withUnitOf(value, next);
          if (converted !== undefined) onChange(converted);
          else if (current === 'auto') onChange(undefined);
        }}
      >
        {UNITS.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        {current === 'custom' ? <option value="custom">…</option> : null}
      </select>
    </span>
  );
}
