import { memo, useMemo, useState, useSyncExternalStore } from 'react';
import type { LoomConfig, WidgetDefinition } from '@mimicak/pageloom-core';
import { ChevronRight, LayoutGrid, List, Search, Star, X } from 'lucide-react';
import { useEditor } from '../context';
import { humanize } from '../controls/FieldList';
import { searchItem, type Range } from '../fuzzy';
import { palettePref, toggleCollapsed, toggleFavourite, usePref } from '../prefs';
import { cx, Highlight, NamedIcon } from '../ui';

type Widget = WidgetDefinition<any, any>;

export interface PaletteGroup {
  id: string;
  title: string;
  widgets: Widget[];
  /** Per widget type, the stretches of its title that matched the search. */
  ranges?: Record<string, Range[]>;
}

/** Category of a widget in the palette: its own, else "Your components" for bound components, else "Basic". */
export function widgetCategory(widget: Widget): string {
  return widget.category ?? (widget.propsMode === 'spread' ? 'custom' : 'basic');
}

/**
 * The palette's content: visible widgets that match the search, grouped by
 * `config.categories` in their order, with unknown category ids as groups of
 * their own at the end. Empty groups are left out. With a search, the widgets
 * of a group are ordered best match first.
 */
export function groupWidgets(config: LoomConfig, query = ''): PaletteGroup[] {
  const searching = query.trim() !== '';
  const groups = new Map<string, PaletteGroup & { scores: Map<string, number> }>();
  for (const category of config.categories) {
    groups.set(category.id, { id: category.id, title: category.title, widgets: [], ranges: {}, scores: new Map() });
  }
  for (const widget of config.registry.list()) {
    if (widget.hidden) continue;
    const hit = searchItem(query, {
      title: widget.title,
      keywords: widget.keywords,
      description: widget.description,
      extra: widget.type,
    });
    if (!hit) continue;
    const id = widgetCategory(widget);
    let group = groups.get(id);
    if (!group) {
      group = { id, title: humanize(id), widgets: [], ranges: {}, scores: new Map() };
      groups.set(id, group);
    }
    group.widgets.push(widget);
    group.ranges![widget.type] = hit.ranges;
    group.scores.set(widget.type, hit.score);
  }
  const out: PaletteGroup[] = [];
  for (const { scores, ...group } of groups.values()) {
    if (group.widgets.length === 0) continue;
    if (searching) group.widgets.sort((a, b) => (scores.get(b.type) ?? 0) - (scores.get(a.type) ?? 0));
    out.push(group);
  }
  return out;
}

/** The widgets for a list of types, in that order, skipping hidden and unregistered ones. */
export function widgetsByType(config: LoomConfig, types: string[]): Widget[] {
  const out: Widget[] = [];
  for (const type of types) {
    const widget = config.registry.get(type);
    if (widget && !widget.hidden) out.push(widget);
  }
  return out;
}

interface ItemProps {
  widget: Widget;
  ranges?: Range[];
  favourite: boolean;
  density: 'grid' | 'list';
}

const PaletteItem = memo(function PaletteItem({ widget, ranges, favourite, density }: ItemProps) {
  const { drag, actions } = useEditor();
  const tip = widget.description ? `${widget.title}: ${widget.description}` : `Add ${widget.title}`;
  return (
    <li className="lme-palette__cell">
      <button
        type="button"
        className="lme-palette__item"
        title={tip}
        onPointerDown={(event) =>
          drag.begin({ kind: 'new', type: widget.type, label: widget.title }, event.nativeEvent, 'editor')
        }
        onClick={() => actions.insertWidget(widget.type)}
      >
        <span className="lme-palette__icon">
          <NamedIcon name={widget.icon ?? (widget.propsMode === 'spread' ? 'component' : 'square')} size={density === 'grid' ? 20 : 16} />
        </span>
        <span className="lme-palette__name">
          <Highlight text={widget.title} ranges={ranges} />
        </span>
        {density === 'list' && widget.description ? (
          <span className="lme-palette__desc" aria-hidden="true">
            {widget.description}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={favourite}
        aria-label={`Favourite: ${widget.title}`}
        title={favourite ? 'Remove from favourites' : 'Add to favourites'}
        className={cx('lme-palette__star', favourite && 'lme-is-on')}
        onClick={() => palettePref.set((current) => toggleFavourite(current, widget.type))}
      >
        <Star size={12} aria-hidden="true" />
      </button>
    </li>
  );
});

interface GroupProps {
  id: string;
  title: string;
  widgets: Widget[];
  ranges?: Record<string, Range[]>;
  favourites: string[];
  density: 'grid' | 'list';
  collapsed: boolean;
  /** `false` while searching: every group with a match is shown open. */
  collapsible: boolean;
}

function PaletteSection({ id, title, widgets, ranges, favourites, density, collapsed, collapsible }: GroupProps) {
  const open = !collapsible || !collapsed;
  const listId = `lme-palette-${id.replace(/[^a-z0-9_-]/gi, '-')}`;
  return (
    <section className={cx('lme-palette__group', open && 'lme-is-open')} aria-label={title}>
      <h3 className="lme-palette__heading">
        <button
          type="button"
          className="lme-palette__toggle"
          aria-expanded={open}
          aria-controls={listId}
          disabled={!collapsible}
          onClick={() => palettePref.set((current) => toggleCollapsed(current, id))}
        >
          <ChevronRight size={12} aria-hidden="true" className="lme-palette__chevron" />
          <span className="lme-palette__title">{title}</span>
          <span className="lme-count" aria-label={`${widgets.length} widgets`}>
            {widgets.length}
          </span>
        </button>
      </h3>
      {open ? (
        <ul className={cx('lme-palette__grid', density === 'list' && 'lme-palette__grid--list')} id={listId}>
          {widgets.map((widget) => (
            <PaletteItem
              key={widget.type}
              widget={widget}
              ranges={ranges?.[widget.type]}
              favourite={favourites.includes(widget.type)}
              density={density}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Left panel tab: every widget that can be added. Drag to the page, or click
 * to add after the selection. Follows the registry live, so widgets
 * registered after the editor opened show up without a reload.
 */
export function Palette() {
  const { config } = useEditor();
  const [query, setQuery] = useState('');
  const prefs = usePref(palettePref);
  const version = useSyncExternalStore(config.registry.subscribe, config.registry.getVersion, config.registry.getVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupWidgets(config, query), [config, query, version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const favourites = useMemo(() => widgetsByType(config, prefs.favourites), [config, prefs.favourites, version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recents = useMemo(() => widgetsByType(config, prefs.recents), [config, prefs.recents, version]);
  const searching = query.trim() !== '';
  const total = groups.reduce((sum, group) => sum + group.widgets.length, 0);
  const shared = { favourites: prefs.favourites, density: prefs.density };

  return (
    <div className="lme-palette" data-density={prefs.density}>
      <div className="lme-palette__bar">
        <label className="lme-search">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            className="lme-search__input"
            placeholder="Search widgets"
            aria-label="Search widgets"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
          {query ? (
            <button type="button" className="lme-search__clear" aria-label="Clear the search" onClick={() => setQuery('')}>
              <X size={13} aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <button
          type="button"
          className="lme-iconbtn"
          aria-label={prefs.density === 'grid' ? 'Show widgets as a list' : 'Show widgets as a grid'}
          title={prefs.density === 'grid' ? 'List view' : 'Grid view'}
          onClick={() => palettePref.set((current) => ({ ...current, density: current.density === 'grid' ? 'list' : 'grid' }))}
        >
          {prefs.density === 'grid' ? <List size={15} aria-hidden="true" /> : <LayoutGrid size={15} aria-hidden="true" />}
        </button>
      </div>
      <p className="lme-sr-only" role="status" aria-live="polite">
        {searching ? `${total} ${total === 1 ? 'widget matches' : 'widgets match'}.` : ''}
      </p>
      {searching && groups.length === 0 ? (
        <div className="lme-empty lme-empty--block">
          <p>No widget matches “{query.trim()}”.</p>
          <p className="lme-muted">Try another word, or look in the Blocks tab.</p>
          <button type="button" className="lme-btn lme-btn--default" onClick={() => setQuery('')}>
            Clear the search
          </button>
        </div>
      ) : null}
      {!searching && favourites.length > 0 ? (
        <PaletteSection id="lme-favourites" title="Favourites" widgets={favourites} collapsed={prefs.collapsed.includes('lme-favourites')} collapsible {...shared} />
      ) : null}
      {!searching && recents.length > 0 ? (
        <PaletteSection id="lme-recents" title="Recently used" widgets={recents} collapsed={prefs.collapsed.includes('lme-recents')} collapsible {...shared} />
      ) : null}
      {groups.map((group) => (
        <PaletteSection
          key={group.id}
          id={group.id}
          title={group.title}
          widgets={group.widgets}
          ranges={searching ? group.ranges : undefined}
          collapsed={prefs.collapsed.includes(group.id)}
          collapsible={!searching}
          {...shared}
        />
      ))}
    </div>
  );
}
