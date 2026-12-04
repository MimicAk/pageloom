import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { collectDefaults } from '@mimicak/pageloom-core';
import { ChevronDown, ChevronUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-react';
import type { ControlProps } from '../context';
import { cx, IconButton } from '../ui';
import { FieldList, fieldLabel } from './FieldList';

type Row = Record<string, unknown>;

/** Returns a copy of `items` with the item at `from` moved so that it ends up at index `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item as T);
  return next;
}

/** Index a row dragged to `y` would take, from the vertical centres of the rows. */
export function reorderIndex(rows: Array<{ top: number; height: number }>, y: number): number {
  let index = 0;
  for (const row of rows) {
    if (y > row.top + row.height / 2) index++;
  }
  return index;
}

function rowTitle(row: Row, labelProp: string | undefined, index: number): string {
  const candidate = labelProp ? row[labelProp] : undefined;
  if (typeof candidate === 'string' && candidate.trim()) return candidate.replace(/<[^>]+>/g, '').trim();
  if (typeof candidate === 'number') return String(candidate);
  return `Item ${index + 1}`;
}

export function RepeaterControl({ id, name, field, value, onChange }: ControlProps<Row[]>) {
  const items: Row[] = Array.isArray(value) ? value : [];
  const fields = field.fields ?? {};
  const [open, setOpen] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const label = fieldLabel(name, field);

  const commit = (next: Row[]) => onChange(next);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    commit(moveItem(items, from, to));
    setOpen((current) => {
      if (current === null) return null;
      if (current === from) return to;
      if (from < current && to >= current) return current - 1;
      if (from > current && to <= current) return current + 1;
      return current;
    });
  };

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>, from: number) => {
    if (event.button !== 0) return;
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    let moved = false;
    let target = from;
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!moved) {
        moved = true;
        try {
          handle.setPointerCapture(pointerId);
        } catch {
          /* keep going without capture */
        }
      }
      const rows = Array.from(list.current?.children ?? []).map((row) => {
        const box = row.getBoundingClientRect();
        return { top: box.top, height: box.height };
      });
      // Position among all rows, then as an index once the dragged row is taken out.
      const position = reorderIndex(rows, e.clientY);
      target = position > from ? position - 1 : position;
      setDrag({ from, to: target });
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setDrag(null);
      if (moved && e.type === 'pointerup') move(from, target);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  return (
    <div className="lme-repeater" role="group" aria-labelledby={`${id}__label`}>
      {items.length === 0 ? <p className="lme-empty lme-empty--small">No items yet.</p> : null}
      <ol className="lme-repeater__list" ref={list}>
        {items.map((row, index) => {
          const title = rowTitle(row, field.itemLabel, index);
          const isOpen = open === index;
          const panelId = `${id}-row-${index}`;
          return (
            <li
              key={index}
              className={cx(
                'lme-repeater__row',
                isOpen && 'lme-is-open',
                drag?.from === index && 'lme-is-dragging',
                drag && drag.from !== index && drag.to === index && (drag.to > drag.from ? 'lme-drop-after' : 'lme-drop-before'),
              )}
            >
              <div className="lme-repeater__head">
                <button
                  type="button"
                  className="lme-repeater__grip"
                  aria-label={`Drag to reorder ${title}. Use the move buttons with the keyboard.`}
                  title="Drag to reorder"
                  tabIndex={-1}
                  onPointerDown={(event) => startDrag(event, index)}
                >
                  <GripVertical size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="lme-repeater__title"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpen(isOpen ? null : index)}
                >
                  {title}
                </button>
                <IconButton label={`Move ${title} up`} className="lme-iconbtn--small" disabled={index === 0} onClick={() => move(index, index - 1)}>
                  <ChevronUp size={14} aria-hidden="true" />
                </IconButton>
                <IconButton label={`Move ${title} down`} className="lme-iconbtn--small" disabled={index === items.length - 1} onClick={() => move(index, index + 1)}>
                  <ChevronDown size={14} aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`Duplicate ${title}`}
                  className="lme-iconbtn--small"
                  onClick={() => {
                    const next = [...items];
                    next.splice(index + 1, 0, structuredCloneSafe(row));
                    commit(next);
                    setOpen(index + 1);
                  }}
                >
                  <Copy size={13} aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`Remove ${title}`}
                  className="lme-iconbtn--small lme-iconbtn--danger"
                  onClick={() => {
                    commit(items.filter((_, i) => i !== index));
                    setOpen((current) => (current === null || current === index ? null : current > index ? current - 1 : current));
                  }}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </IconButton>
              </div>
              {isOpen ? (
                <div className="lme-repeater__body" id={panelId}>
                  <FieldList
                    fields={fields}
                    values={{ ...collectDefaults(fields), ...row }}
                    idPrefix={panelId}
                    onChange={(prop, next) => {
                      const updated: Row = { ...row };
                      if (next === undefined) delete updated[prop];
                      else updated[prop] = next;
                      commit(items.map((item, i) => (i === index ? updated : item)));
                    }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="lme-btn lme-btn--default lme-repeater__add"
        onClick={() => {
          commit([...items, { ...collectDefaults(fields) }]);
          setOpen(items.length);
        }}
      >
        <Plus size={14} aria-hidden="true" />
        Add {label.toLowerCase().replace(/s$/, '') || 'item'}
      </button>
    </div>
  );
}

function structuredCloneSafe<T>(value: T): T {
  try {
    return typeof structuredClone === 'function' ? structuredClone(value) : (JSON.parse(JSON.stringify(value)) as T);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

export function GroupControl({ id, field, value, onChange }: ControlProps<Row>) {
  const fields = field.fields ?? {};
  const current: Row = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return (
    <div className="lme-group" role="group" aria-labelledby={`${id}__label`}>
      <FieldList
        fields={fields}
        values={{ ...collectDefaults(fields), ...current }}
        idPrefix={id}
        onChange={(prop, next) => {
          const updated: Row = { ...current };
          if (next === undefined) delete updated[prop];
          else updated[prop] = next;
          onChange(Object.keys(updated).length > 0 ? updated : undefined);
        }}
      />
    </div>
  );
}
