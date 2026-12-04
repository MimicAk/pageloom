import { useMemo, useState } from 'react';
import { collectDefaults, evaluateCondition, type ControlField } from '@mimicak/pageloom-core';
import { CornerLeftUp, MousePointerClick, Search, X } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { FieldList, fieldLabel } from '../controls/FieldList';
import { editableInfo, nodeInfo, type TargetInfo } from '../selectors';
import { locate } from '../store';
import { Button, IconButton, NamedIcon, Section, Tabs, useEvent } from '../ui';
import { AdvancedTab } from './AdvancedTab';
import { StyleTab } from './StyleTab';

type TabId = 'content' | 'style' | 'advanced';

const sameValue = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Whether a field matches the filter typed above the controls (every word, in the label, name or section title). */
export function fieldMatches(name: string, field: ControlField, section: string, filter: string): boolean {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${fieldLabel(name, field)} ${name} ${section} ${field.description ?? ''}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/**
 * The props of a node that differ from the widget's defaults: these get the
 * marker and the "reset to default" button.
 */
export function changedProps(defaults: Record<string, unknown>, stored: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(stored)) {
    if (!sameValue(value, defaults[name])) out[name] = value;
  }
  return out;
}

function ContentTab({ info, filter, sectionKey }: { info: TargetInfo; filter: string; sectionKey: string }) {
  const { store, config } = useEditor();
  const isEditable = info.kind === 'editable';
  const nodeType = useEditorState((state) =>
    info.kind === 'node' ? (locate(state.document, info.id)?.node.type ?? '') : '',
  );
  const defaults = useMemo(() => {
    if (isEditable) return {};
    const definition = config.registry.get(nodeType);
    return { ...collectDefaults(definition?.controls), ...(definition?.defaultProps as Record<string, unknown> | undefined) };
  }, [config, isEditable, nodeType]);
  const onChange = useEvent((name: string, value: unknown) =>
    store.setProp(info.selection, name, value, `prop:${info.kind}:${info.id}:${name}`),
  );
  const onReset = useEvent((name: string) => {
    if (isEditable) store.resetOverride(info.id, name);
    else store.setProp(info.selection, name, defaults[name]);
  });
  const filtering = filter.trim() !== '';
  const sections = info.sections
    .filter((section) => evaluateCondition(section.when, info.values))
    .map((section) => ({
      section,
      fields: filtering
        ? Object.fromEntries(Object.entries(section.fields).filter(([name, field]) => fieldMatches(name, field, section.title, filter)))
        : section.fields,
    }))
    .filter((entry) => !filtering || Object.keys(entry.fields).length > 0);
  const hasOverride = isEditable && (Object.keys(info.stored).length > 0 || !!info.style || !!info.meta);
  const marked = useMemo(() => (isEditable ? info.stored : changedProps(defaults, info.stored)), [isEditable, info.stored, defaults]);

  if (!info.known) {
    return (
      <p className="lme-alert lme-alert--warning" role="note">
        {isEditable
          ? 'This editable area is no longer on the page. Its saved changes are kept.'
          : `The widget type “${info.typeTitle}” is not registered in this app, so its settings cannot be shown. The element is kept as it is.`}
      </p>
    );
  }

  return (
    <div className="lme-tab-body">
      {isEditable && !filtering ? (
        <div className="lme-source">
          <p>
            This element is part of the page’s code. Changes made here are saved on top of it.
          </p>
          <Button disabled={!hasOverride} onClick={() => store.resetOverride(info.id)}>
            Reset to source
          </Button>
        </div>
      ) : null}
      {sections.length === 0 ? (
        <p className="lme-empty">
          {filtering ? `No content setting matches “${filter.trim()}”.` : 'This element has no content settings.'}
        </p>
      ) : null}
      {sections.map(({ section, fields }, index) => (
        <Section
          key={section.id ?? `${section.title}-${index}`}
          title={section.title}
          persistKey={`${sectionKey}:content:${section.id ?? section.title}`}
          forceOpen={filtering}
        >
          <FieldList
            fields={fields}
            values={info.values}
            stored={marked}
            idPrefix={`lme-c-${info.id}-${index}`}
            onChange={onChange}
            onReset={onReset}
            resetLabel={isEditable ? 'Reset to source' : 'Reset to default'}
          />
        </Section>
      ))}
    </div>
  );
}

/** Right panel: settings of the selected node or editable. */
export function Inspector() {
  const { store, config } = useEditor();
  const selection = useEditorState((state) => state.selection);
  const node = useEditorState((state) =>
    state.selection?.kind === 'node' ? (locate(state.document, state.selection.id)?.node ?? null) : null,
  );
  const hasParent = useEditorState((state) =>
    state.selection?.kind === 'node' ? !!locate(state.document, state.selection.id)?.parent : false,
  );
  const registration = useEditorState((state) =>
    state.selection?.kind === 'editable' ? (state.editables[state.selection.id] ?? null) : null,
  );
  const override = useEditorState((state) =>
    state.selection?.kind === 'editable' ? (state.document.overrides[state.selection.id] ?? null) : null,
  );
  const [tab, setTab] = useState<TabId>('content');
  // The filter belongs to the element it was typed for: selecting another one starts without it.
  const filterKey = selection ? `${selection.kind}:${selection.id}` : '';
  const [filterState, setFilterState] = useState({ key: '', text: '' });
  const filter = filterState.key === filterKey ? filterState.text : '';
  const setFilter = (text: string) => setFilterState({ key: filterKey, text });

  const info = useMemo<TargetInfo | null>(() => {
    if (!selection) return null;
    if (selection.kind === 'node') return node ? nodeInfo(config, node) : null;
    return editableInfo(selection.id, registration ?? undefined, override ?? undefined);
  }, [selection, node, registration, override, config]);

  if (!info) {
    return (
      <aside className="lme-panel lme-inspector" aria-label="Element settings">
        <div className="lme-inspector__empty">
          <MousePointerClick size={22} aria-hidden="true" />
          <p>Select something on the page to change it.</p>
          <p className="lme-muted">Double-click a text to edit it in place.</p>
        </div>
      </aside>
    );
  }

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'content', label: 'Content' },
    ...(info.styleGroups.length > 0 ? [{ id: 'style' as const, label: 'Style' }] : []),
    { id: 'advanced', label: 'Advanced' },
  ];
  const active = tabs.some((t) => t.id === tab) ? tab : 'content';
  // Open and closed sections are remembered per widget type, not per element.
  const sectionKey = info.kind === 'editable' ? 'editable' : (node?.type ?? 'unknown');

  return (
    <aside className="lme-panel lme-inspector" aria-label="Element settings">
      <header className="lme-inspector__header">
        <span className="lme-inspector__icon">
          <NamedIcon name={info.icon ?? (info.kind === 'editable' ? 'pencil-line' : 'square')} size={16} />
        </span>
        <div className="lme-inspector__titles">
          <h2 className="lme-inspector__title" title={info.title}>
            {info.title}
          </h2>
          {info.title !== info.typeTitle ? <p className="lme-muted">{info.typeTitle}</p> : null}
        </div>
        {hasParent ? (
          <IconButton label="Select the containing element" onClick={() => store.selectParent()}>
            <CornerLeftUp size={15} aria-hidden="true" />
          </IconButton>
        ) : null}
      </header>
      <div className="lme-inspector__sticky">
        <Tabs<TabId> tabs={tabs} value={active} onChange={setTab} label="Settings" idBase="lme-inspector" />
        {active === 'advanced' ? null : (
          <label className="lme-search lme-inspector__filter">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              className="lme-search__input"
              placeholder={active === 'style' ? 'Filter style options' : 'Filter settings'}
              aria-label="Filter the settings below"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && filter) {
                  event.stopPropagation();
                  setFilter('');
                }
              }}
            />
            {filter ? (
              <button type="button" className="lme-search__clear" aria-label="Clear the filter" onClick={() => setFilter('')}>
                <X size={13} aria-hidden="true" />
              </button>
            ) : null}
          </label>
        )}
      </div>
      <div
        className="lme-inspector__body"
        role="tabpanel"
        id={`lme-inspector-panel-${active}`}
        aria-labelledby={`lme-inspector-tab-${active}`}
        // A new element starts with fresh control state.
        key={`${info.kind}:${info.id}:${active}`}
      >
        {active === 'content' ? <ContentTab info={info} filter={filter} sectionKey={sectionKey} /> : null}
        {active === 'style' ? <StyleTab info={info} filter={filter} sectionKey={sectionKey} /> : null}
        {active === 'advanced' ? <AdvancedTab info={info} /> : null}
      </div>
    </aside>
  );
}
