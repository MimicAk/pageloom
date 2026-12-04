import { useState } from 'react';
import type { StyleDeclarations, StyleGroupId } from '@pageloom/core';
import { RotateCcw } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { ColorInput } from '../controls/color';
import { AssetPicker } from '../controls/media';
import { SidesInput, type Sides } from '../controls/spacing';
import type { TargetInfo } from '../selectors';
import { Button, cx, Section } from '../ui';
import {
  declarationsFor,
  fieldProperties,
  inheritedDeclarations,
  parseStyleInput,
  STYLE_GROUPS,
  styleTargetFor,
  type StyleField,
} from './styleGroups';

const text = (value: string | number | undefined): string => (value === undefined ? '' : String(value));

interface RowProps {
  field: StyleField;
  id: string;
  own: StyleDeclarations;
  inherited: StyleDeclarations;
  set(declarations: Record<string, string | number | undefined>): void;
}

function StyleRow({ field, id, own, inherited, set }: RowProps) {
  const { config, dataSource } = useEditor();
  const [picking, setPicking] = useState(false);
  const properties = fieldProperties(field);
  const isSet = properties.some((property) => own[property] !== undefined);
  const reset = () => set(Object.fromEntries(properties.map((property) => [property, undefined])));

  let input;
  if (field.kind === 'sides') {
    const sides = field.properties.map((property) => text(own[property])) as Sides;
    const placeholders = field.properties.map((property) => text(inherited[property])) as Sides;
    input = (
      <SidesInput
        id={id}
        sides={sides}
        placeholders={placeholders}
        onChange={(next) =>
          set(Object.fromEntries(field.properties.map((property, index) => [property, next[index] || undefined])))
        }
      />
    );
  } else {
    const { property } = field;
    const value = own[property];
    const fallback = text(inherited[property]);
    if (field.kind === 'select') {
      const known = field.options.some(([option]) => option === text(value));
      input = (
        <select
          id={id}
          className="lme-input lme-select"
          value={text(value)}
          onChange={(event) => set({ [property]: event.target.value || undefined })}
        >
          <option value="">{fallback ? `Inherited (${fallback})` : 'Default'}</option>
          {field.options.map(([option, label]) => (
            <option key={option} value={option}>
              {label}
            </option>
          ))}
          {value !== undefined && !known ? <option value={text(value)}>{text(value)}</option> : null}
        </select>
      );
    } else if (field.kind === 'color') {
      input = (
        <ColorInput
          id={id}
          label={field.label}
          value={value === undefined ? undefined : text(value)}
          placeholder={fallback || undefined}
          onChange={(next) => set({ [property]: next })}
        />
      );
    } else if (field.kind === 'slider') {
      const number = typeof value === 'number' ? value : Number(value);
      const shown = value !== undefined && Number.isFinite(number) ? number : Number(fallback) || field.max;
      input = (
        <span className="lme-slider">
          <input
            id={id}
            className="lme-slider__range"
            type="range"
            min={field.min}
            max={field.max}
            step={field.step}
            value={shown}
            onChange={(event) => set({ [property]: Number(event.target.value) })}
          />
          <output className="lme-slider__value" htmlFor={id}>
            {value === undefined ? '–' : shown}
          </output>
        </span>
      );
    } else if (field.kind === 'font') {
      const fonts = config.tokens.fonts ?? [];
      const known = fonts.some((font) => font.value === text(value));
      input = (
        <div className="lme-stack">
          {fonts.length > 0 ? (
            <select
              className="lme-input lme-select"
              aria-label="Font from the site's fonts"
              value={known ? text(value) : ''}
              onChange={(event) => set({ [property]: event.target.value || undefined })}
            >
              <option value="">{value !== undefined && !known ? 'Custom' : fallback ? 'Inherited' : 'Default'}</option>
              {fonts.map((font) => (
                <option key={font.id} value={font.value}>
                  {font.label}
                </option>
              ))}
            </select>
          ) : null}
          <input
            id={id}
            className="lme-input"
            type="text"
            spellCheck={false}
            value={text(value)}
            placeholder={fallback || 'Font family, e.g. Georgia, serif'}
            onChange={(event) => set({ [property]: event.target.value || undefined })}
          />
        </div>
      );
    } else {
      input = (
        <div className="lme-stack">
          <input
            id={id}
            className="lme-input"
            type="text"
            spellCheck={false}
            value={text(value)}
            placeholder={fallback || field.placeholder || (field.kind === 'length' ? 'auto, 24, 50%, 2rem' : '')}
            onChange={(event) =>
              set({ [property]: field.kind === 'length' ? parseStyleInput(event.target.value) : event.target.value || undefined })
            }
          />
          {field.kind === 'image' ? (
            <Button onClick={() => setPicking(true)}>Choose image</Button>
          ) : null}
          {picking ? (
            <AssetPicker
              dataSource={dataSource}
              onClose={() => setPicking(false)}
              onPick={(asset) => {
                setPicking(false);
                set({ [property]: `url("${asset.url.replace(/["\\\n]/g, '')}")` });
              }}
            />
          ) : null}
        </div>
      );
    }
  }

  return (
    <div className={cx('lme-field', isSet && 'lme-is-set')}>
      <div className="lme-field__head">
        {field.kind === 'sides' ? (
          <span className="lme-field__label" id={`${id}__label`}>
            {field.label}
          </span>
        ) : (
          <label className="lme-field__label" htmlFor={id} id={`${id}__label`}>
            {field.label}
          </label>
        )}
        {isSet ? (
          <>
            <span className="lme-field__dot" title="Set here" aria-hidden="true" />
            <button type="button" className="lme-field__reset" onClick={reset} title="Reset" aria-label={`Reset ${field.label}`}>
              <RotateCcw size={12} aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>
      {input}
    </div>
  );
}

export function StyleTab({ info }: { info: TargetInfo }) {
  const { store, config } = useEditor();
  const breakpoint = useEditorState((state) => state.breakpoint);
  const styleState = useEditorState((state) => state.styleState);
  const target = styleTargetFor(config, breakpoint, styleState);
  const own = declarationsFor(info.style, target);
  const inherited = inheritedDeclarations(config, info.style, target);
  const get = (property: string) => own[property] ?? inherited[property];
  const breakpointDef = config.breakpoints.find((b) => b.id === breakpoint);
  const isBase = breakpoint === config.breakpoints[0]?.id;
  const allowed = new Set<StyleGroupId>(info.styleGroups);
  const groups = STYLE_GROUPS.filter((group) => allowed.has(group.id));

  const set = (declarations: Record<string, string | number | undefined>) =>
    store.setStyles(info.selection, target, declarations);

  if (groups.length === 0) {
    return <p className="lme-empty">This element has no style options.</p>;
  }

  return (
    <div className="lme-style">
      <div className="lme-style__scope">
        <div className="lme-segmented" role="group" aria-label="State to style">
          {(['normal', 'hover'] as const).map((state) => (
            <button
              key={state}
              type="button"
              className={cx('lme-segmented__item', styleState === state && 'lme-is-active')}
              aria-pressed={styleState === state}
              onClick={() => store.setStyleState(state)}
            >
              {state === 'normal' ? 'Normal' : 'On hover'}
            </button>
          ))}
        </div>
        <p className="lme-style__note">
          {styleState === 'hover'
            ? 'These styles apply while the pointer is over the element.'
            : isBase
              ? 'These styles apply on every screen size unless a smaller one overrides them.'
              : `These styles apply on ${breakpointDef?.label ?? breakpoint}${
                  breakpointDef?.maxWidth ? ` (up to ${breakpointDef.maxWidth}px wide)` : ''
                } only.`}
        </p>
      </div>
      {groups.map((group) => {
        const properties = group.fields.flatMap(fieldProperties);
        const count = new Set(properties.filter((property) => own[property] !== undefined)).size;
        return (
          <Section
            key={group.id}
            title={group.title}
            defaultOpen={count > 0 || group.id === 'layout' || group.id === 'spacing' || group.id === 'typography'}
            aside={
              count > 0 ? (
                <button
                  type="button"
                  className="lme-section__reset"
                  onClick={() => set(Object.fromEntries(properties.map((property) => [property, undefined])))}
                  aria-label={`Reset ${group.title} (${count} set)`}
                  title={`Reset ${group.title}`}
                >
                  <span className="lme-count">{count}</span>
                  <RotateCcw size={12} aria-hidden="true" />
                </button>
              ) : null
            }
          >
            <div className="lme-fields">
              {group.fields.map((field, index) =>
                field.when && !field.when(get) ? null : (
                  <StyleRow
                    key={`${target}-${index}`}
                    field={field}
                    id={`lme-style-${info.id}-${group.id}-${index}`}
                    own={own}
                    inherited={inherited}
                    set={set}
                  />
                ),
              )}
            </div>
          </Section>
        );
      })}
    </div>
  );
}
