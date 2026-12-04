import { useEffect, useId, useState } from 'react';
import type { RevisionSummary } from '@mimicak/pageloom-core';
import { useEditor, useEditorState } from './context';
import { CodeControl } from './controls/basic';
import { isDirty } from './store';
import { Button, Dialog } from './ui';

export function PageSettingsDialog({ onClose }: { onClose(): void }) {
  const { store } = useEditor();
  const id = useId();
  const [initial] = useState(() => store.getState().document);
  const [title, setTitle] = useState(initial.title ?? initial.settings.title ?? '');
  const [description, setDescription] = useState(initial.settings.description ?? '');
  const [customCss, setCustomCss] = useState(initial.settings.customCss ?? '');

  const apply = () => {
    store.updatePage({ title, settings: { title: title.trim(), description: description.trim(), customCss } });
    onClose();
  };

  return (
    <Dialog
      title="Page settings"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={apply}>
            Apply
          </Button>
        </>
      }
    >
      <form
        className="lme-fields"
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <div className="lme-field">
          <div className="lme-field__head">
            <label className="lme-field__label" htmlFor={`${id}-title`}>
              Title
            </label>
          </div>
          <input id={`${id}-title`} className="lme-input" type="text" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="lme-field">
          <div className="lme-field__head">
            <label className="lme-field__label" htmlFor={`${id}-description`}>
              Description
            </label>
          </div>
          <textarea
            id={`${id}-description`}
            className="lme-input lme-textarea"
            rows={3}
            value={description}
            aria-describedby={`${id}-description-help`}
            onChange={(event) => setDescription(event.target.value)}
          />
          <p className="lme-field__help" id={`${id}-description-help`}>
            A sentence or two for search engines and link previews. {description.trim().length} characters.
          </p>
        </div>
        <div className="lme-field">
          <div className="lme-field__head">
            <label className="lme-field__label" htmlFor={`${id}-css`}>
              Custom CSS for this page
            </label>
          </div>
          <CodeControl
            id={`${id}-css`}
            name="customCss"
            field={{ type: 'code', placeholder: '.my-class { }' }}
            value={customCss}
            values={{}}
            onChange={(value) => setCustomCss(value ?? '')}
          />
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function formatWhen(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  const minutes = Math.round((now - time) / 60000);
  if (minutes >= 0 && minutes < 1) return 'Just now';
  if (minutes >= 0 && minutes < 60) return `${minutes} min ago`;
  return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function RevisionsDialog({ onClose }: { onClose(): void }) {
  const { store, dataSource } = useEditor();
  const pageKey = useEditorState((state) => state.pageKey);
  const dirty = useEditorState(isDirty);
  const busy = useEditorState((state) => state.busy !== 'idle');
  const [revisions, setRevisions] = useState<RevisionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    dataSource.listRevisions(pageKey).then(
      (items) => alive && setRevisions(items),
      (reason: unknown) => {
        if (!alive) return;
        setRevisions([]);
        setError(`The earlier versions could not be loaded. ${reason instanceof Error ? reason.message : ''}`.trim());
      },
    );
    return () => {
      alive = false;
    };
  }, [dataSource, pageKey]);

  const restore = async (id: string) => {
    setError(null);
    const ok = await store.restoreRevision(id);
    if (ok) onClose();
    else {
      setConfirming(null);
      setError(store.getState().problem?.message ?? 'The version could not be restored.');
      store.dismissProblem();
    }
  };

  return (
    <Dialog title="Earlier versions" onClose={onClose}>
      {error ? (
        <p className="lme-alert lme-alert--error" role="alert">
          {error}
        </p>
      ) : null}
      {revisions === null ? (
        <p className="lme-empty" role="status">
          Loading…
        </p>
      ) : revisions.length === 0 && !error ? (
        <p className="lme-empty">No earlier versions yet. One is kept each time the page is saved or published.</p>
      ) : (
        <ul className="lme-revisions">
          {revisions.map((revision) => (
            <li key={revision.id} className="lme-revisions__row">
              <div className="lme-revisions__info">
                <span className="lme-revisions__when">{formatWhen(revision.createdAt)}</span>
                <span className="lme-muted">
                  {revision.kind === 'publish' ? 'Published' : 'Draft saved'}
                  {revision.author ? ` by ${revision.author}` : ''}
                </span>
              </div>
              {confirming === revision.id ? (
                <div className="lme-revisions__confirm" role="group" aria-label="Confirm restoring this version">
                  <span>{dirty ? 'Your unsaved changes will be replaced.' : 'Replace the current draft?'}</span>
                  <Button variant="primary" disabled={busy} onClick={() => void restore(revision.id)}>
                    {busy ? 'Restoring…' : 'Restore'}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirming(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button onClick={() => setConfirming(revision.id)}>Restore…</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');

export interface ShortcutGroup {
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}

/** Every keyboard shortcut of the editor, as shown in the shortcuts dialog. `mod` is `Ctrl` or `⌘`. */
export function shortcutGroups(mod: string = isMac ? '⌘' : 'Ctrl'): ShortcutGroup[] {
  return [
    {
      title: 'General',
      items: [
        { keys: ['/'], label: 'Open the command palette' },
        { keys: [mod, 'K'], label: 'Open the command palette (also while typing)' },
        { keys: ['?'], label: 'Show this list' },
        { keys: [mod, 'S'], label: 'Save the draft' },
        { keys: [mod, 'Z'], label: 'Undo' },
        { keys: [mod, 'Shift', 'Z'], label: 'Redo' },
        { keys: [mod, '\\'], label: 'Show or hide both side panels' },
        { keys: ['Esc'], label: 'Close a dialog or menu, or leave the preview' },
      ],
    },
    {
      title: 'Selected element',
      items: [
        { keys: ['Esc'], label: 'Select the containing element' },
        { keys: ['Alt', '↑'], label: 'Move up among its siblings' },
        { keys: ['Alt', '↓'], label: 'Move down among its siblings' },
        { keys: [mod, 'D'], label: 'Duplicate' },
        { keys: [mod, 'C'], label: 'Copy' },
        { keys: [mod, 'V'], label: 'Paste after the selection' },
        { keys: ['Del'], label: 'Delete' },
      ],
    },
    {
      title: 'Layers',
      items: [
        { keys: ['↑', '↓'], label: 'Move between rows' },
        { keys: ['←', '→'], label: 'Collapse or expand a row' },
        { keys: ['Enter'], label: 'Select the row' },
        { keys: ['F2'], label: 'Rename (or double-click)' },
        { keys: ['Alt', '↑ ↓'], label: 'Reorder the row' },
      ],
    },
    {
      title: 'Size and spacing fields',
      items: [
        { keys: ['↑', '↓'], label: 'Step the value by 1' },
        { keys: ['Shift', '↑ ↓'], label: 'Step by 10' },
        { keys: ['Alt', '↑ ↓'], label: 'Step by 0.1' },
        { keys: ['Drag the label'], label: 'Scrub the value' },
      ],
    },
    {
      title: 'Panels and canvas',
      items: [
        { keys: ['← →'], label: 'Resize a panel (on its handle); Enter resets it' },
        { keys: ['Double-click'], label: 'On a panel handle: back to the default width' },
        { keys: ['Double-click'], label: 'On a text of the page: edit it in place' },
      ],
    },
  ];
}

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  return (
    <Dialog title="Keyboard shortcuts" size="large" onClose={onClose}>
      <div className="lme-shortcuts">
        {shortcutGroups().map((group) => (
          <section key={group.title} className="lme-shortcuts__group" aria-label={group.title}>
            <h3 className="lme-shortcuts__title">{group.title}</h3>
            <dl className="lme-shortcuts__list">
              {group.items.map((item, index) => (
                <div key={index} className="lme-shortcuts__row">
                  <dt>{item.label}</dt>
                  <dd>
                    {item.keys.map((key, at) => (
                      <kbd key={at} className="lme-kbd">
                        {key}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

export function ExitDialog({ onClose, onExit }: { onClose(): void; onExit(): void }) {
  const { store } = useEditor();
  const busy = useEditorState((state) => state.busy !== 'idle');
  return (
    <Dialog
      title="Leave the editor?"
      size="small"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep editing
          </Button>
          <Button variant="danger" onClick={onExit}>
            Leave without saving
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={async () => {
              if (await store.save()) onExit();
              else onClose();
            }}
          >
            Save draft and leave
          </Button>
        </>
      }
    >
      <p>This page has changes that are not saved yet.</p>
    </Dialog>
  );
}
