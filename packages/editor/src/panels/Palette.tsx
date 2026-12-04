import { useMemo, useState } from 'react';
import type { LoomConfig, WidgetDefinition } from '@pageloom/core';
import { Search } from 'lucide-react';
import { useEditor } from '../context';
import { humanize } from '../controls/FieldList';
import { NamedIcon } from '../ui';

export interface PaletteGroup {
  id: string;
  title: string;
  widgets: Array<WidgetDefinition<any, any>>;
}

/** Category of a widget in the palette: its own, else "Your components" for bound components, else "Basic". */
export function widgetCategory(widget: WidgetDefinition<any, any>): string {
  return widget.category ?? (widget.propsMode === 'spread' ? 'custom' : 'basic');
}

/**
 * The palette's content: visible widgets that match the search, grouped by
 * `config.categories` in their order, with unknown category ids as groups of
 * their own at the end. Empty groups are left out.
 */
export function groupWidgets(config: LoomConfig, query = ''): PaletteGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map<string, PaletteGroup>();
  for (const category of config.categories) {
    groups.set(category.id, { id: category.id, title: category.title, widgets: [] });
  }
  for (const widget of config.registry.list()) {
    if (widget.hidden) continue;
    if (words.length > 0) {
      const haystack = [widget.title, widget.type, widget.description ?? '', ...(widget.keywords ?? [])]
        .join(' ')
        .toLowerCase();
      if (!words.every((word) => haystack.includes(word))) continue;
    }
    const id = widgetCategory(widget);
    let group = groups.get(id);
    if (!group) {
      group = { id, title: humanize(id), widgets: [] };
      groups.set(id, group);
    }
    group.widgets.push(widget);
  }
  return [...groups.values()].filter((group) => group.widgets.length > 0);
}

/** Left panel tab: every widget that can be added, searchable. Drag to the page, or click to add after the selection. */
export function Palette() {
  const { store, config, drag } = useEditor();
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const groups = useMemo(() => groupWidgets(config, query), [config, query]);

  const add = (widget: WidgetDefinition<any, any>) => {
    const id = store.insertWidget(widget.type);
    setMessage(
      id
        ? `${widget.title} added.`
        : `${widget.title} cannot be placed here. Select a place that accepts it, or drag it onto the page.`,
    );
  };

  return (
    <div className="lme-palette">
      <label className="lme-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          className="lme-search__input"
          placeholder="Search widgets"
          aria-label="Search widgets"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <p className="lme-sr-only" role="status" aria-live="polite">
        {message}
      </p>
      {message && !message.endsWith('added.') ? (
        <p className="lme-alert lme-alert--warning" aria-hidden="true">
          {message}
        </p>
      ) : null}
      {groups.length === 0 ? <p className="lme-empty">No widget matches “{query}”.</p> : null}
      {groups.map((group) => (
        <section key={group.id} className="lme-palette__group" aria-label={group.title}>
          <h3 className="lme-palette__heading">{group.title}</h3>
          <ul className="lme-palette__grid">
            {group.widgets.map((widget) => (
              <li key={widget.type}>
                <button
                  type="button"
                  className="lme-palette__item"
                  title={widget.description ?? `Add ${widget.title}`}
                  onPointerDown={(event) =>
                    drag.begin({ kind: 'new', type: widget.type, label: widget.title }, event.nativeEvent, 'editor')
                  }
                  onClick={() => add(widget)}
                >
                  <span className="lme-palette__icon">
                    <NamedIcon name={widget.icon ?? (widget.propsMode === 'spread' ? 'component' : 'square')} size={18} />
                  </span>
                  <span className="lme-palette__name">{widget.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
