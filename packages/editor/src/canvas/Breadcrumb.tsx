import type { LoomConfig } from '@mimicak/pageloom-core';
import { ChevronRight } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { humanize } from '../controls/FieldList';
import { nodeTitle } from '../selectors';
import { locate, type EditorState } from '../store';

export interface Crumb {
  /** Node id; `null` for the area the path starts in (the page or a region). */
  id: string | null;
  label: string;
  current: boolean;
}

/** The path from the area down to the selected element. Empty without a selection. */
export function crumbsFor(state: Pick<EditorState, 'selection' | 'document' | 'regions' | 'editables'>, config: LoomConfig): Crumb[] {
  const selection = state.selection;
  if (!selection) return [];
  if (selection.kind === 'editable') {
    const label = state.document.overrides[selection.id]?.meta?.label || state.editables[selection.id]?.title || selection.id;
    return [
      { id: null, label: 'Page', current: false },
      { id: selection.id, label, current: true },
    ];
  }
  const location = locate(state.document, selection.id);
  if (!location) return [];
  const area =
    location.area.kind === 'root' ? 'Page' : (state.regions[location.area.regionId]?.title ?? humanize(location.area.regionId));
  return [
    { id: null, label: area, current: false },
    ...location.ancestors.map((ancestor) => ({ id: ancestor.id, label: nodeTitle(config, ancestor), current: false })),
    { id: location.node.id, label: nodeTitle(config, location.node), current: true },
  ];
}

/**
 * The selected element's ancestors, at the bottom of the canvas. Click one to
 * select it; the first entry (the page or region) clears the selection.
 */
export function Breadcrumb() {
  const { store, config } = useEditor();
  // The location object is new whenever the document changes; the path is short, so that is fine.
  const selection = useEditorState((state) => state.selection);
  const document = useEditorState((state) => state.document);
  const regions = useEditorState((state) => state.regions);
  const editables = useEditorState((state) => state.editables);
  const crumbs = crumbsFor({ selection, document, regions, editables }, config);

  if (crumbs.length === 0) {
    return (
      <p className="lme-crumbs lme-crumbs--empty">
        Nothing selected. Click an element, or press <kbd>/</kbd> for commands.
      </p>
    );
  }

  return (
    <nav className="lme-crumbs" aria-label="Path to the selected element">
      <ol className="lme-crumbs__list">
        {crumbs.map((crumb, index) => (
          <li key={`${crumb.id ?? 'area'}-${index}`} className="lme-crumbs__item">
            {index > 0 ? <ChevronRight size={12} aria-hidden="true" className="lme-crumbs__sep" /> : null}
            {crumb.current ? (
              <span className="lme-crumbs__current" aria-current="location" title={crumb.label}>
                {crumb.label}
              </span>
            ) : (
              <button
                type="button"
                className="lme-crumbs__link"
                title={crumb.id ? `Select ${crumb.label}` : 'Clear the selection'}
                onClick={() => store.select(crumb.id ? { kind: 'node', id: crumb.id } : null)}
                onPointerEnter={() => crumb.id && store.setHover({ kind: 'node', id: crumb.id })}
                onPointerLeave={() => store.setHover(null)}
              >
                {crumb.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
