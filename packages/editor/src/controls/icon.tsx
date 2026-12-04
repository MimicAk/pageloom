import { useMemo, useState } from 'react';
import { icons } from 'lucide-react';
import type { ControlProps } from '../context';
import { iconName } from '../selectors';
import { Button, cx, Dialog, NamedIcon } from '../ui';

const PAGE = 180;
let allNames: string[] | null = null;

/** Every icon name of the built-in set, kebab-case, computed once. */
export function listIconNames(): string[] {
  if (!allNames) allNames = Object.keys(icons).map(iconName).sort();
  return allNames;
}

export function searchIcons(query: string, names: string[] = listIconNames()): string[] {
  const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (words.length === 0) return names;
  return names.filter((name) => words.every((word) => name.includes(word)));
}

function IconPicker({ value, onPick, onClose }: { value?: string; onPick(name: string | undefined): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const matches = useMemo(() => searchIcons(query), [query]);
  const shown = matches.slice(0, limit);
  return (
    <Dialog title="Choose an icon" onClose={onClose} size="large">
      <div className="lme-icons">
        <div className="lme-icons__bar">
          <input
            className="lme-input"
            type="search"
            autoFocus
            aria-label="Search icons"
            placeholder="Search icons, e.g. arrow, mail, star"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(PAGE);
            }}
          />
          {value ? (
            <Button variant="ghost" onClick={() => onPick(undefined)}>
              No icon
            </Button>
          ) : null}
        </div>
        {shown.length === 0 ? (
          <p className="lme-empty">No icon matches “{query}”.</p>
        ) : (
          <ul className="lme-icons__grid">
            {shown.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  className={cx('lme-icons__item', name === value && 'lme-is-active')}
                  title={name}
                  aria-label={name}
                  aria-pressed={name === value}
                  onClick={() => onPick(name)}
                >
                  <NamedIcon name={name} size={20} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {matches.length > shown.length ? (
          <Button onClick={() => setLimit((current) => current + PAGE * 2)}>
            Show more ({matches.length - shown.length} hidden)
          </Button>
        ) : null}
      </div>
    </Dialog>
  );
}

export function IconControl({ id, value, onChange }: ControlProps<string>) {
  const [open, setOpen] = useState(false);
  const name = typeof value === 'string' && value ? value : undefined;
  return (
    <div className="lme-iconpick">
      <button id={id} type="button" className="lme-iconpick__button" onClick={() => setOpen(true)}>
        <span className="lme-iconpick__preview">
          <NamedIcon name={name} size={18} />
        </span>
        <span className="lme-iconpick__name">{name ?? 'Choose an icon'}</span>
      </button>
      {name ? (
        <Button variant="ghost" onClick={() => onChange(undefined)}>
          Remove
        </Button>
      ) : null}
      {open ? (
        <IconPicker
          value={name}
          onClose={() => setOpen(false)}
          onPick={(next) => {
            setOpen(false);
            onChange(next);
          }}
        />
      ) : null}
    </div>
  );
}
