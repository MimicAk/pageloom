import { useMemo, useSyncExternalStore } from 'react';
import type { Placement } from '@mimicak/pageloom-core';
import { LayoutTemplate, Plus } from 'lucide-react';
import { LAYOUTS, layoutTemplate, userBlocksPref, type LayoutId } from '../blocks';
import { useEditor } from '../context';
import { usePref } from '../prefs';
import { locate } from '../store';
import { Button, cx } from '../ui';

const START: Placement = { area: { kind: 'root' }, index: 0 };

/**
 * What an empty page shows instead of a bare drop strip: pick a layout to
 * start with, browse the blocks, or add a single widget. Drawn in the editor
 * window over the canvas; dragging from the palette still drops onto the page.
 */
export function Onboarding({ dimmed }: { dimmed: boolean }) {
  const { store, config, shell, actions } = useEditor();
  const version = useSyncExternalStore(config.registry.subscribe, config.registry.getVersion, config.registry.getVersion);
  const userBlocks = usePref(userBlocksPref);
  const layouts = useMemo(
    () =>
      LAYOUTS.map((layout) => ({ layout, template: layoutTemplate(config, layout.id) })).filter(
        (entry) => entry.template !== null && store.canInsertTemplate(entry.template, START),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, store, version],
  );
  const blockCount = config.blocks.length + userBlocks.length;

  const start = (id: LayoutId, title: string) => {
    const template = layoutTemplate(config, id);
    if (!template) return;
    const ids = actions.insertTemplate(title, template, START);
    const first = ids?.[0] ? locate(store.getState().document, ids[0])?.node : undefined;
    // Select the first column, so that the next widget clicked in the palette lands inside it.
    const column = first?.children?.[0] ?? first;
    if (column) store.select({ kind: 'node', id: column.id });
  };

  return (
    <div className={cx('lme-onboard', dimmed && 'lme-is-dimmed')}>
      <div className="lme-onboard__card">
        <h2 className="lme-onboard__title">Start this page</h2>
        <p className="lme-onboard__lead">
          Choose a layout for the first section, drag a widget in from the left, or begin with a ready-made block.
        </p>
        {layouts.length > 0 ? (
          <ul className="lme-onboard__layouts" aria-label="Layouts for the first section">
            {layouts.map(({ layout }) => (
              <li key={layout.id}>
                <button type="button" className="lme-layout" onClick={() => start(layout.id, layout.title)}>
                  <span className="lme-layout__glyph" aria-hidden="true">
                    {layout.ratios.map((ratio, index) => (
                      <span key={index} style={{ flexGrow: ratio }} />
                    ))}
                  </span>
                  <span className="lme-layout__name">{layout.title}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="lme-onboard__actions">
          <Button variant="primary" onClick={() => shell.open({ kind: 'blocks', placement: START })}>
            <LayoutTemplate size={15} aria-hidden="true" />
            Browse blocks
            {blockCount > 0 ? <span className="lme-count">{blockCount}</span> : null}
          </Button>
          <Button
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              shell.open({ kind: 'insert', placement: START, x: box.left + box.width / 2, y: box.bottom + 8 });
            }}
          >
            <Plus size={15} aria-hidden="true" />
            Add a widget
          </Button>
        </div>
        <p className="lme-onboard__hint">
          Tip: press <kbd>/</kbd> at any time to search every widget, block and command.
        </p>
      </div>
    </div>
  );
}
