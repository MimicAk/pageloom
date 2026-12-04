import { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  History as HistoryIcon,
  Keyboard,
  Minus,
  Monitor,
  Moon,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  RotateCw,
  Settings2,
  Smartphone,
  Sun,
  SunMoon,
  Tablet,
  Undo2,
} from 'lucide-react';
import type { BreakpointDef } from '@mimicak/pageloom-core';
import { useEditor, useEditorState, useShell } from './context';
import type { ThemeMode } from './prefs';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS } from './shell';
import { isDirty, type EditorState } from './store';
import { Button, cx, IconButton } from './ui';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
export const MOD = isMac ? '⌘' : 'Ctrl+';

function BreakpointIcon({ breakpoint, index }: { breakpoint: BreakpointDef; index: number }) {
  const width = breakpoint.previewWidth;
  if (index === 0 || width >= 1000) return <Monitor size={16} aria-hidden="true" />;
  if (width >= 600) return <Tablet size={16} aria-hidden="true" />;
  return <Smartphone size={16} aria-hidden="true" />;
}

/** One short line that says where the page stands. */
export function statusText(state: Pick<EditorState, 'busy' | 'problem' | 'unpublished' | 'document' | 'savedDocument'>): string {
  if (state.busy === 'saving') return 'Saving…';
  if (state.busy === 'publishing') return 'Publishing…';
  if (state.problem?.kind === 'conflict') return 'Not saved: newer version exists';
  if (state.problem) return 'Not saved';
  if (state.document !== state.savedDocument) return 'Unsaved changes';
  return state.unpublished ? 'Draft saved' : 'Published';
}

/** `saved`, `saving`, `unsaved` or `error`: what the save indicator shows. */
export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

export function saveState(state: Pick<EditorState, 'busy' | 'problem' | 'document' | 'savedDocument'>): SaveState {
  if (state.busy !== 'idle') return 'saving';
  if (state.problem) return 'error';
  return state.document !== state.savedDocument ? 'unsaved' : 'saved';
}

const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'auto'];
const THEME_NAME: Record<ThemeMode, string> = { light: 'Light', dark: 'Dark', auto: 'System' };

/** The theme after `mode` when the switch is pressed: light, dark, system, light... */
export function nextTheme(mode: ThemeMode): ThemeMode {
  return THEME_ORDER[(THEME_ORDER.indexOf(mode) + 1) % THEME_ORDER.length] ?? 'auto';
}

function ZoomControl() {
  const { shell, canvas } = useEditor();
  const zoom = useShell((state) => state.zoom);
  const current = () => Math.round((canvas.scale || 1) * 100);
  const known = zoom === 'fit' || (ZOOM_STEPS as readonly number[]).includes(zoom);
  return (
    <div className="lme-zoom" role="group" aria-label="Zoom">
      <IconButton label="Zoom out" disabled={zoom !== 'fit' && zoom <= ZOOM_MIN} onClick={() => shell.zoomBy(-1, current())}>
        <Minus size={14} aria-hidden="true" />
      </IconButton>
      <select
        className="lme-zoom__select"
        aria-label="Zoom level"
        title="Zoom"
        value={String(zoom)}
        onChange={(event) => shell.setZoom(event.target.value === 'fit' ? 'fit' : Number(event.target.value))}
      >
        <option value="fit">Fit</option>
        {known ? null : <option value={String(zoom)}>{zoom}%</option>}
        {ZOOM_STEPS.map((step) => (
          <option key={step} value={String(step)}>
            {step}%
          </option>
        ))}
      </select>
      <IconButton label="Zoom in" disabled={zoom !== 'fit' && zoom >= ZOOM_MAX} onClick={() => shell.zoomBy(1, current())}>
        <Plus size={14} aria-hidden="true" />
      </IconButton>
    </div>
  );
}

interface TopBarProps {
  title: string;
  onExit?: () => void;
  onPageSettings(): void;
  onRevisions(): void;
  /** The colour scheme in use; with `onTheme` the switch is shown. */
  theme?: ThemeMode;
  onTheme?(mode: ThemeMode): void;
  /** Which side panels are open; with `onTogglePanel` the two toggle buttons are shown. */
  panels?: { left: boolean; right: boolean };
  onTogglePanel?(side: 'left' | 'right'): void;
  onShortcuts?(): void;
}

export function TopBar({ title, onExit, onPageSettings, onRevisions, theme = 'auto', onTheme, panels, onTogglePanel, onShortcuts }: TopBarProps) {
  const { store, config, actions, shell } = useEditor();
  const breakpoint = useEditorState((state) => state.breakpoint);
  const canUndo = useEditorState((state) => state.canUndo);
  const canRedo = useEditorState((state) => state.canRedo);
  const dirty = useEditorState(isDirty);
  const busy = useEditorState((state) => state.busy);
  const unpublished = useEditorState((state) => state.unpublished);
  const status = useEditorState(statusText);
  const hasProblem = useEditorState((state) => !!state.problem);
  const save = useEditorState(saveState);
  const retry = useEditorState((state) =>
    state.problem && state.problem.kind !== 'conflict' && state.problem.action !== 'restore' ? state.problem.action : null,
  );
  const [published, setPublished] = useState(false);
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : SunMoon;

  return (
    <header className="lme-topbar">
      <div className="lme-topbar__start">
        {onExit ? (
          <IconButton label="Leave the editor" onClick={onExit}>
            <ArrowLeft size={17} aria-hidden="true" />
          </IconButton>
        ) : null}
        <button type="button" className="lme-topbar__title" onClick={onPageSettings} title="Page settings">
          <span className="lme-topbar__name">{title}</span>
          <Settings2 size={14} aria-hidden="true" />
          <span className="lme-sr-only">Open page settings</span>
        </button>
        <span
          className={cx('lme-status', dirty && 'lme-status--dirty', hasProblem && 'lme-status--problem')}
          data-state={save}
          role="status"
          aria-live="polite"
        >
          <span className="lme-status__dot" aria-hidden="true" />
          <span className="lme-status__text">{published && !dirty && !unpublished ? 'Published just now' : status}</span>
        </span>
        {retry && busy === 'idle' ? (
          <button
            type="button"
            className="lme-status__retry"
            onClick={() => void (retry === 'publish' ? actions.publish() : actions.save())}
          >
            <RotateCw size={12} aria-hidden="true" />
            Retry
          </button>
        ) : null}
      </div>

      <div className="lme-topbar__middle">
        <div className="lme-segmented" role="group" aria-label="Screen size">
          {config.breakpoints.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={cx('lme-segmented__item', item.id === breakpoint && 'lme-is-active')}
              aria-pressed={item.id === breakpoint}
              aria-label={`${item.label}, ${item.previewWidth}px wide`}
              title={`${item.label} · ${item.previewWidth}px`}
              onClick={() => {
                shell.setCustomWidth(null);
                store.setBreakpoint(item.id);
              }}
            >
              <BreakpointIcon breakpoint={item} index={index} />
            </button>
          ))}
        </div>
        <span className="lme-topbar__divider" aria-hidden="true" />
        <IconButton label={`Undo (${MOD}Z)`} disabled={!canUndo} onClick={() => store.undo()}>
          <Undo2 size={16} aria-hidden="true" />
        </IconButton>
        <IconButton label={`Redo (${isMac ? '⇧⌘Z' : 'Ctrl+Shift+Z'})`} disabled={!canRedo} onClick={() => store.redo()}>
          <Redo2 size={16} aria-hidden="true" />
        </IconButton>
        <span className="lme-topbar__divider" aria-hidden="true" />
        <ZoomControl />
      </div>

      <div className="lme-topbar__end">
        {panels && onTogglePanel ? (
          <>
            <IconButton
              label={panels.left ? 'Hide the left panel' : 'Show the left panel'}
              active={panels.left}
              onClick={() => onTogglePanel('left')}
            >
              <PanelLeft size={16} aria-hidden="true" />
            </IconButton>
            <IconButton
              label={panels.right ? 'Hide the settings panel' : 'Show the settings panel'}
              active={panels.right}
              onClick={() => onTogglePanel('right')}
            >
              <PanelRight size={16} aria-hidden="true" />
            </IconButton>
            <span className="lme-topbar__divider" aria-hidden="true" />
          </>
        ) : null}
        {onTheme ? (
          <IconButton
            label={`Theme: ${THEME_NAME[theme]}. Switch to ${THEME_NAME[nextTheme(theme)].toLowerCase()}.`}
            onClick={() => onTheme(nextTheme(theme))}
          >
            <ThemeIcon size={16} aria-hidden="true" />
          </IconButton>
        ) : null}
        {onShortcuts ? (
          <IconButton label="Keyboard shortcuts (?)" onClick={onShortcuts}>
            <Keyboard size={16} aria-hidden="true" />
          </IconButton>
        ) : null}
        <IconButton label="Earlier versions" onClick={onRevisions}>
          <HistoryIcon size={16} aria-hidden="true" />
        </IconButton>
        <Button variant="ghost" onClick={() => store.setPreview(true)}>
          <Eye size={15} aria-hidden="true" />
          Preview
        </Button>
        <Button disabled={!dirty || busy !== 'idle'} onClick={() => void actions.save()} title={`Save draft (${MOD}S)`}>
          {busy === 'saving' ? 'Saving…' : 'Save draft'}
        </Button>
        <Button
          variant="primary"
          disabled={busy !== 'idle' || (!dirty && !unpublished)}
          onClick={async () => {
            setPublished(false);
            if (await actions.publish()) setPublished(true);
          }}
        >
          {busy === 'publishing' ? 'Publishing…' : 'Publish'}
        </Button>
      </div>
    </header>
  );
}

/** Banner under the top bar for a failed save or publish, with the ways out. */
export function ProblemBanner() {
  const { store } = useEditor();
  const problem = useEditorState((state) => state.problem);
  const busy = useEditorState((state) => state.busy !== 'idle');
  const status = useEditorState((state) => state.status);
  if (!problem || status !== 'ready') return null;

  if (problem.kind === 'conflict') {
    return (
      <div className="lme-banner lme-banner--conflict" role="alert">
        <div className="lme-banner__text">
          <strong>This page was saved somewhere else while you were editing.</strong>
          <span>
            Your changes are still here but are not saved. Load the newer version (your changes are lost), or save
            yours over it.
          </span>
        </div>
        <div className="lme-banner__actions">
          <Button disabled={busy} onClick={() => void store.load()}>
            Load the newer version
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void store.save({ overwrite: true })}>
            Save mine over it
          </Button>
        </div>
      </div>
    );
  }

  const what =
    problem.action === 'publish'
      ? 'The page could not be published.'
      : problem.action === 'restore'
        ? 'The version could not be restored.'
        : 'The draft could not be saved.';
  return (
    <div className="lme-banner lme-banner--error" role="alert">
      <div className="lme-banner__text">
        <strong>{what}</strong>
        <span>{problem.message} Your changes are still here.</span>
      </div>
      <div className="lme-banner__actions">
        {problem.action === 'restore' ? null : (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void (problem.action === 'publish' ? store.publish() : store.save())}
          >
            Try again
          </Button>
        )}
        <Button variant="ghost" onClick={() => store.dismissProblem()}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
