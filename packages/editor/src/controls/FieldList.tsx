import { Component, memo, type ErrorInfo, type ReactNode } from 'react';
import { isFieldVisible, type ControlField } from '@mimicak/pageloom-core';
import { RotateCcw } from 'lucide-react';
import { useEditorOptional, type ControlProps } from '../context';
import { cx } from '../ui';
import { resolveControl } from './registry';

/** Control types that draw their own label (or are a heading for nested fields). */
const BLOCK_TYPES = new Set(['repeater', 'group']);
const INLINE_TYPES = new Set(['toggle']);

export function humanize(name: string): string {
  const spaced = name.replace(/[-_]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

export const fieldLabel = (name: string, field: ControlField): string => field.label ?? humanize(name);

/** A field definition the editor can draw: an object with a string `type`. */
export function isValidField(field: unknown): field is ControlField {
  return !!field && typeof field === 'object' && typeof (field as { type?: unknown }).type === 'string';
}

/**
 * Keeps one broken control (a custom control that throws, or a field whose value has an
 * unexpected shape) from taking the whole editor down: the row shows a note instead.
 */
class FieldBoundary extends Component<{ label: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`[pageloom] The setting "${this.props.label}" could not be shown.`, error, info.componentStack);
  }
  render() {
    if (this.state.failed) {
      return (
        <p className="lme-field__missing" role="note">
          The setting “{this.props.label}” could not be shown.
        </p>
      );
    }
    return this.props.children;
  }
}

interface FieldRowProps {
  name: string;
  field: ControlField;
  id: string;
  value: unknown;
  values: Record<string, unknown>;
  /** The value is stored (differs from the source); shows the marker and the reset button. */
  overridden: boolean;
  resetLabel?: string;
  onChange(name: string, value: unknown): void;
  onReset?(name: string): void;
}

const FieldRow = memo(function FieldRow(props: FieldRowProps) {
  const { name, field, id, value, values, overridden, onChange, onReset } = props;
  const env = useEditorOptional();
  const Control = resolveControl(field.type, env?.controls);
  const label = fieldLabel(name, field);
  const block = BLOCK_TYPES.has(field.type);
  const inline = INLINE_TYPES.has(field.type);

  const controlProps: ControlProps = {
    field,
    name,
    id,
    value,
    values,
    onChange: (next) => onChange(name, next),
  };

  let control: ReactNode;
  if (Control) {
    control = <Control {...controlProps} />;
  } else {
    control = (
      <p className="lme-field__missing" role="note">
        No control is registered for the type “{field.type}”.
      </p>
    );
  }

  const reset =
    overridden && onReset ? (
      <button
        type="button"
        className="lme-field__reset"
        onClick={() => onReset(name)}
        title={props.resetLabel ?? 'Reset'}
        aria-label={`${props.resetLabel ?? 'Reset'}: ${label}`}
      >
        <RotateCcw size={12} aria-hidden="true" />
      </button>
    ) : null;

  return (
    <div
      className={cx('lme-field', `lme-field--${field.type.replace(/[^a-z0-9-]/gi, '-')}`, inline && 'lme-field--inline', overridden && 'lme-is-set')}
      data-field={name}
    >
      <div className="lme-field__head">
        {block ? (
          <span className="lme-field__label" id={`${id}__label`}>
            {label}
          </span>
        ) : (
          <label className="lme-field__label" htmlFor={id} id={`${id}__label`}>
            {label}
          </label>
        )}
        {overridden && onReset ? <span className="lme-field__dot" aria-hidden="true" /> : null}
        {reset}
        {inline ? <span className="lme-field__inline-input">{control}</span> : null}
      </div>
      {inline ? null : control}
      {field.description ? <p className="lme-field__help">{field.description}</p> : null}
    </div>
  );
});

export interface FieldListProps {
  fields: Record<string, ControlField>;
  /** Values the controls show (stored values merged over defaults). */
  values: Record<string, unknown>;
  /** Only the stored values; used with `onReset` to mark what was changed. */
  stored?: Record<string, unknown>;
  idPrefix: string;
  onChange(name: string, value: unknown): void;
  onReset?(name: string): void;
  resetLabel?: string;
}

/** Renders the controls for a map of fields, honouring each field's `when` condition. */
export function FieldList({ fields, values, stored, idPrefix, onChange, onReset, resetLabel }: FieldListProps) {
  const rows: ReactNode[] = [];
  for (const [name, field] of Object.entries(fields ?? {})) {
    if (!isValidField(field)) {
      // A malformed definition (for example a section list spread into a field map) is skipped, not fatal.
      if (typeof console !== 'undefined') console.warn(`[pageloom] Skipped the setting "${name}": a field needs a string \`type\`.`);
      continue;
    }
    if (!isFieldVisible(field, values)) continue;
    rows.push(
      <FieldBoundary key={name} label={fieldLabel(name, field)}>
      <FieldRow
        key={name}
        name={name}
        field={field}
        id={`${idPrefix}-${name}`}
        value={values[name]}
        values={values}
        overridden={!!stored && Object.prototype.hasOwnProperty.call(stored, name)}
        onChange={onChange}
        onReset={onReset}
        resetLabel={resetLabel}
      />
      </FieldBoundary>,
    );
  }
  return <div className="lme-fields">{rows}</div>;
}
