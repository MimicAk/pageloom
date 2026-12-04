import { X } from 'lucide-react';
import { useEditorOptional, type ControlProps } from '../context';
import { cx } from '../ui';

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `#abc` -> `#aabbcc`; anything that is not a hex colour gives the fallback (the native picker only takes #rrggbb). */
export function toPickerHex(value: string | undefined, fallback = '#000000'): string {
  if (!value || !HEX.test(value)) return fallback;
  if (value.length === 4) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`.toLowerCase();
  }
  return value.toLowerCase();
}

interface ColorInputProps {
  id: string;
  value: string | undefined;
  onChange(value: string | undefined): void;
  placeholder?: string;
  label?: string;
}

/** Colour text field with a native picker, the config's token swatches and a clear button. */
export function ColorInput({ id, value, onChange, placeholder, label }: ColorInputProps) {
  const env = useEditorOptional();
  const tokens = env?.config.tokens.colors ?? [];
  const current = typeof value === 'string' ? value : '';
  return (
    <div className="lme-color">
      <div className="lme-color__row">
        <span className="lme-color__well" style={{ ['--lme-swatch' as string]: current || 'transparent' }}>
          <input
            type="color"
            className="lme-color__native"
            aria-label={`${label ?? 'Colour'} picker`}
            value={toPickerHex(current)}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
        <input
          id={id}
          className="lme-input"
          type="text"
          spellCheck={false}
          value={current}
          placeholder={placeholder ?? '#000000, rgb(), var(--token)…'}
          onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.value)}
        />
        {current ? (
          <button type="button" className="lme-iconbtn lme-iconbtn--small" aria-label="Clear colour" title="Clear colour" onClick={() => onChange(undefined)}>
            <X size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {tokens.length > 0 ? (
        <div className="lme-color__tokens" role="group" aria-label="Colour tokens">
          {tokens.map((token) => (
            <button
              key={token.id}
              type="button"
              className={cx('lme-color__token', token.value === current && 'lme-is-active')}
              style={{ ['--lme-swatch' as string]: token.value }}
              title={token.label}
              aria-label={token.label}
              aria-pressed={token.value === current}
              onClick={() => onChange(token.value)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ColorControl({ id, field, value, onChange }: ControlProps<string>) {
  return <ColorInput id={id} value={value} onChange={onChange} placeholder={field.placeholder} label={field.label} />;
}
