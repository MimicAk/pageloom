import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useEditor } from '../context';
import { CodeControl, ToggleControl } from '../controls/basic';
import type { TargetInfo } from '../selectors';
import { Button, IconButton, Section } from '../ui';

const ATTRIBUTE_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;

/** Why an attribute name is refused, or `null` when it is fine. */
export function attributeProblem(name: string): string | null {
  if (name === '') return null;
  if (!ATTRIBUTE_NAME.test(name)) return 'Use letters, digits, “-” and “_” only.';
  if (/^on/i.test(name)) return 'Event handler attributes are not allowed.';
  if (/^(id|class|style)$/i.test(name)) return 'Use the fields above for id and class, and the Style tab for styles.';
  return null;
}

type AttributeRow = { name: string; value: string };

export function rowsToAttributes(rows: AttributeRow[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const row of rows) {
    const name = row.name.trim();
    if (name && !attributeProblem(name)) result[name] = row.value;
  }
  return result;
}

function AttributesEditor({ info }: { info: TargetInfo }) {
  const { store } = useEditor();
  // Local rows keep half-typed names and the row order; the stored record only gets valid rows.
  const [rows, setRows] = useState<AttributeRow[]>(() =>
    Object.entries(info.meta?.attributes ?? {}).map(([name, value]) => ({ name, value })),
  );
  const update = (next: AttributeRow[]) => {
    setRows(next);
    store.setMeta(info.selection, { attributes: rowsToAttributes(next) }, `meta:${info.id}:attributes`);
  };
  return (
    <div className="lme-attrs">
      {rows.map((row, index) => {
        const problem = attributeProblem(row.name.trim());
        return (
          <div className="lme-attrs__row" key={index}>
            <input
              className="lme-input"
              type="text"
              spellCheck={false}
              aria-label={`Attribute ${index + 1} name`}
              aria-invalid={problem ? true : undefined}
              placeholder="data-name"
              value={row.name}
              onChange={(event) => update(rows.map((r, i) => (i === index ? { ...r, name: event.target.value } : r)))}
            />
            <input
              className="lme-input"
              type="text"
              aria-label={`Attribute ${index + 1} value`}
              placeholder="value"
              value={row.value}
              onChange={(event) => update(rows.map((r, i) => (i === index ? { ...r, value: event.target.value } : r)))}
            />
            <IconButton label={`Remove attribute ${row.name || index + 1}`} className="lme-iconbtn--small" onClick={() => update(rows.filter((_, i) => i !== index))}>
              <Trash2 size={13} aria-hidden="true" />
            </IconButton>
            {problem ? (
              <p className="lme-field__error" role="alert">
                {problem}
              </p>
            ) : null}
          </div>
        );
      })}
      <Button onClick={() => setRows([...rows, { name: '', value: '' }])}>
        <Plus size={14} aria-hidden="true" />
        Add attribute
      </Button>
    </div>
  );
}

export function AdvancedTab({ info }: { info: TargetInfo }) {
  const { store, config } = useEditor();
  const meta = info.meta ?? {};
  const base = `lme-adv-${info.id}`;
  const setMeta = (patch: Parameters<typeof store.setMeta>[1], key: string) =>
    store.setMeta(info.selection, patch, `meta:${info.id}:${key}`);
  const hiddenOn = meta.hiddenOn ?? [];

  return (
    <div className="lme-advanced">
      <Section title="Identity">
        <div className="lme-fields">
          <div className="lme-field">
            <div className="lme-field__head">
              <label className="lme-field__label" htmlFor={`${base}-label`}>
                Name in the navigator
              </label>
            </div>
            <input
              id={`${base}-label`}
              className="lme-input"
              type="text"
              value={meta.label ?? ''}
              placeholder={info.typeTitle}
              onChange={(event) => setMeta({ label: event.target.value || undefined }, 'label')}
            />
          </div>
          <div className="lme-field">
            <div className="lme-field__head">
              <label className="lme-field__label" htmlFor={`${base}-class`}>
                CSS classes
              </label>
            </div>
            <input
              id={`${base}-class`}
              className="lme-input"
              type="text"
              spellCheck={false}
              value={meta.className ?? ''}
              placeholder="my-class another-class"
              onChange={(event) => setMeta({ className: event.target.value.replace(/[^\w\s:/.[\]%-]/g, '') || undefined }, 'class')}
            />
          </div>
          <div className="lme-field">
            <div className="lme-field__head">
              <label className="lme-field__label" htmlFor={`${base}-id`}>
                HTML id
              </label>
            </div>
            <input
              id={`${base}-id`}
              className="lme-input"
              type="text"
              spellCheck={false}
              value={meta.htmlId ?? ''}
              placeholder="section-name"
              aria-describedby={`${base}-id-help`}
              onChange={(event) => setMeta({ htmlId: event.target.value.replace(/[^\w:.-]/g, '') || undefined }, 'id')}
            />
            <p className="lme-field__help" id={`${base}-id-help`}>
              Lets links jump here with #{meta.htmlId || 'section-name'}. Must be unique on the page.
            </p>
          </div>
          {info.kind === 'node' ? (
            <div className="lme-field lme-field--inline">
              <div className="lme-field__head">
                <label className="lme-field__label" htmlFor={`${base}-locked`}>
                  Lock (cannot be moved or deleted)
                </label>
                <span className="lme-field__inline-input">
                  <ToggleControl
                    id={`${base}-locked`}
                    name="locked"
                    field={{ type: 'toggle' }}
                    value={!!meta.locked}
                    values={{}}
                    onChange={(value) => setMeta({ locked: value || undefined }, 'locked')}
                  />
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </Section>

      <Section title="Visibility">
        <fieldset className="lme-checks">
          <legend className="lme-field__label">Hide on</legend>
          {config.breakpoints.map((breakpoint) => (
            <label className="lme-check" key={breakpoint.id}>
              <input
                type="checkbox"
                checked={hiddenOn.includes(breakpoint.id)}
                onChange={(event) =>
                  setMeta(
                    {
                      hiddenOn: event.target.checked
                        ? [...hiddenOn.filter((id) => id !== breakpoint.id), breakpoint.id]
                        : hiddenOn.filter((id) => id !== breakpoint.id),
                    },
                    'hidden',
                  )
                }
              />
              <span>{breakpoint.label}</span>
            </label>
          ))}
        </fieldset>
      </Section>

      <Section title="Attributes" defaultOpen={Object.keys(meta.attributes ?? {}).length > 0}>
        <AttributesEditor key={info.id} info={info} />
      </Section>

      <Section title="Custom CSS" defaultOpen={!!meta.customCss}>
        <div className="lme-field">
          <div className="lme-field__head">
            <label className="lme-field__label" htmlFor={`${base}-css`}>
              CSS for this element
            </label>
          </div>
          <CodeControl
            id={`${base}-css`}
            name="customCss"
            field={{ type: 'code', placeholder: 'selector { }\nselector:hover { }' }}
            value={meta.customCss ?? ''}
            values={{}}
            onChange={(value) => setMeta({ customCss: value || undefined }, 'css')}
          />
          <p className="lme-field__help">
            Write <code>selector</code> where this element’s own selector should go.
          </p>
        </div>
      </Section>
    </div>
  );
}
