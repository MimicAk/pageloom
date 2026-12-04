import { useEffect, useId, useState } from 'react';
import type { RevisionSummary } from '@pageloom/core';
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
