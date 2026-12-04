import { useMemo, useState } from 'react';
import { evaluateCondition } from '@pageloom/core';
import { CornerLeftUp, MousePointerClick } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { FieldList } from '../controls/FieldList';
import { editableInfo, nodeInfo, type TargetInfo } from '../selectors';
import { locate } from '../store';
import { Button, IconButton, NamedIcon, Section, Tabs, useEvent } from '../ui';
import { AdvancedTab } from './AdvancedTab';
import { StyleTab } from './StyleTab';

type TabId = 'content' | 'style' | 'advanced';

function ContentTab({ info }: { info: TargetInfo }) {
  const { store } = useEditor();
  const onChange = useEvent((name: string, value: unknown) =>
    store.setProp(info.selection, name, value, `prop:${info.kind}:${info.id}:${name}`),
  );
  const onReset = useEvent((name: string) => store.resetOverride(info.id, name));
  const isEditable = info.kind === 'editable';
  const sections = info.sections.filter((section) => evaluateCondition(section.when, info.values));
  const hasOverride = isEditable && (Object.keys(info.stored).length > 0 || !!info.style || !!info.meta);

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
      {isEditable ? (
        <div className="lme-source">
          <p>
            This element is part of the page’s code. Changes made here are saved on top of it.
          </p>
          <Button disabled={!hasOverride} onClick={() => store.resetOverride(info.id)}>
            Reset to source
          </Button>
        </div>
      ) : null}
      {sections.length === 0 ? <p className="lme-empty">This element has no content settings.</p> : null}
      {sections.map((section, index) => (
        <Section key={section.id ?? `${section.title}-${index}`} title={section.title}>
          <FieldList
            fields={section.fields}
            values={info.values}
            stored={isEditable ? info.stored : undefined}
            idPrefix={`lme-c-${info.id}-${index}`}
            onChange={onChange}
            onReset={isEditable ? onReset : undefined}
            resetLabel="Reset to source"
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

  return (
    <aside className="lme-panel lme-inspector" aria-label="Element settings">
      <header className="lme-inspector__header">
        <span className="lme-inspector__icon">
          <NamedIcon name={info.icon ?? (info.kind === 'editable' ? 'pencil-line' : 'square')} size={16} />
        </span>
        <div className="lme-inspector__titles">
          <h2 className="lme-inspector__title">{info.title}</h2>
          {info.title !== info.typeTitle ? <p className="lme-muted">{info.typeTitle}</p> : null}
        </div>
        {hasParent ? (
          <IconButton label="Select the containing element" onClick={() => store.selectParent()}>
            <CornerLeftUp size={15} aria-hidden="true" />
          </IconButton>
        ) : null}
      </header>
      <Tabs<TabId> tabs={tabs} value={active} onChange={setTab} label="Settings" idBase="lme-inspector" />
      <div
        className="lme-inspector__body"
        role="tabpanel"
        id={`lme-inspector-panel-${active}`}
        aria-labelledby={`lme-inspector-tab-${active}`}
        // A new element starts with fresh section and control state.
        key={`${info.kind}:${info.id}:${active}`}
      >
        {active === 'content' ? <ContentTab info={info} /> : null}
        {active === 'style' ? <StyleTab info={info} /> : null}
        {active === 'advanced' ? <AdvancedTab info={info} /> : null}
      </div>
    </aside>
  );
}
