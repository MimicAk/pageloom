import { useState } from 'react';
import { Link2, Unlink2 } from 'lucide-react';
import type { ControlProps } from '../context';
import { IconButton } from '../ui';

export type Sides = [top: string, right: string, bottom: string, left: string];

const SIDE_LABELS = ['Top', 'Right', 'Bottom', 'Left'] as const;

/** Splits a CSS value list on spaces that are not inside parentheses (`calc(1px + 2px) 4px`). */
function splitValues(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value.trim()) {
    if (char === '(') depth++;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (/\s/.test(char) && depth === 0) {
      if (current) parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** CSS shorthand (`10px 20px`) to the four sides. An empty or missing value gives four empty strings. */
export function parseSpacing(value: unknown): Sides {
  if (typeof value === 'number') return [`${value}px`, `${value}px`, `${value}px`, `${value}px`];
  if (typeof value !== 'string' || !value.trim()) return ['', '', '', ''];
  const [a = '', b, c, d] = splitValues(value);
  if (b === undefined) return [a, a, a, a];
  if (c === undefined) return [a, b, a, b];
  if (d === undefined) return [a, b, c, b];
  return [a, b, c, d];
}

/** A bare number gets the unit; everything else is kept as typed. */
export function withUnit(raw: string, unit = 'px'): string {
  const value = raw.trim();
  if (value === '') return '';
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) return Number(value) === 0 ? '0' : `${value}${unit}`;
  return value;
}

/** The four sides to the shortest CSS shorthand. All sides empty gives `undefined`; single empty sides become `0`. */
export function formatSpacing(sides: Sides): string | undefined {
  if (sides.every((side) => side.trim() === '')) return undefined;
  const [top, right, bottom, left] = sides.map((side) => side.trim() || '0') as Sides;
  if (top === right && top === bottom && top === left) return top;
  if (top === bottom && right === left) return `${top} ${right}`;
  if (right === left) return `${top} ${right} ${bottom}`;
  return `${top} ${right} ${bottom} ${left}`;
}

interface SidesInputProps {
  id: string;
  sides: Sides;
  unit?: string;
  onChange(sides: Sides): void;
  /** Placeholder per side (for example the value inherited from a wider breakpoint). */
  placeholders?: Sides;
}

/** Four side inputs with a link toggle: while linked, typing in one side sets all four. */
export function SidesInput({ id, sides, unit = 'px', onChange, placeholders }: SidesInputProps) {
  const [linked, setLinked] = useState(() => sides.every((side) => side === sides[0]));
  // What is being typed; committed with its unit on blur so "1" does not turn into "1px" mid-typing.
  const [draft, setDraft] = useState<{ index: number; text: string } | null>(null);

  const apply = (index: number, text: string) => {
    const value = withUnit(text, unit);
    const next = (linked ? [value, value, value, value] : sides.map((side, i) => (i === index ? value : side))) as Sides;
    onChange(next);
  };

  return (
    <div className="lme-sides" role="group" aria-labelledby={`${id}__label`}>
      {SIDE_LABELS.map((label, index) => (
        <label key={label} className="lme-sides__cell">
          <input
            id={index === 0 ? id : undefined}
            className="lme-input"
            type="text"
            inputMode="decimal"
            spellCheck={false}
            value={draft?.index === index ? draft.text : sides[index]}
            placeholder={placeholders?.[index] || '–'}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              setDraft({ index, text: event.target.value });
              apply(index, event.target.value);
            }}
            onBlur={() => setDraft(null)}
          />
          <span className="lme-sides__name">{label}</span>
        </label>
      ))}
      <IconButton
        label={linked ? 'Sides are linked. Unlink to set each side.' : 'Link all sides'}
        active={linked}
        className="lme-sides__link"
        onClick={() => setLinked((value) => !value)}
      >
        {linked ? <Link2 size={14} aria-hidden="true" /> : <Unlink2 size={14} aria-hidden="true" />}
      </IconButton>
    </div>
  );
}

export function SpacingControl({ id, field, value, onChange }: ControlProps<string>) {
  return (
    <SidesInput id={id} sides={parseSpacing(value)} unit={field.unit} onChange={(sides) => onChange(formatSpacing(sides))} />
  );
}
