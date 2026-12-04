import { memo, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Placement } from '@mimicak/pageloom-core';
import { BookmarkPlus, Download, LayoutTemplate, Pencil, Search, Trash2, Upload, X } from 'lucide-react';
import {
  addUserBlock,
  allBlocks,
  countTemplateNodes,
  deleteUserBlock,
  exportUserBlocks,
  groupBlocks,
  importUserBlocks,
  renameUserBlock,
  restoreUserBlock,
  templatesOf,
  USER_BLOCK_CATEGORY,
  userBlocksPref,
  wireframe,
  type AnyBlock,
  type UserBlock,
  type WireBox,
} from '../blocks';
import { useEditor, useEditorState } from '../context';
import type { Range } from '../fuzzy';
import { usePref } from '../prefs';
import { nodeTitle } from '../selectors';
import { locate } from '../store';
import { Button, cx, Dialog, Highlight } from '../ui';

function Wire({ box }: { box: WireBox }) {
  if (box.kind !== 'box') return <span className={`lme-wire__leaf lme-wire__leaf--${box.kind}`} />;
  return (
    <span className="lme-wire__box" data-dir={box.direction} data-empty={box.children.length === 0 ? '' : undefined}>
      {box.children.map((child, index) => (
        <Wire key={index} box={child} />
      ))}
      {box.more > 0 ? <span className="lme-wire__more" /> : null}
    </span>
  );
}

/** A schematic of a block: nested boxes by widget type, drawn from the template tree (nothing is rendered live). */
export const BlockThumb = memo(function BlockThumb({ block }: { block: Pick<AnyBlock, 'template'> }) {
  const { config } = useEditor();
  const version = useSyncExternalStore(config.registry.subscribe, config.registry.getVersion, config.registry.getVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const boxes = useMemo(() => wireframe(config, templatesOf(block)), [config, block.template, version]);
  return (
    <span className="lme-wire" aria-hidden="true">
      {boxes.map((box, index) => (
        <Wire key={index} box={box} />
      ))}
    </span>
  );
});

function download(name: string, text: string): boolean {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

interface CardProps {
  block: AnyBlock;
  ranges: Range[];
  placement: Placement | null;
  draggable: boolean;
  onInserted?(): void;
}

const BlockCard = memo(function BlockCard({ block, ranges, placement, draggable, onInserted }: CardProps) {
  const { actions, drag, shell } = useEditor();
  const [renaming, setRenaming] = useState(false);
  const templates = templatesOf(block);
  const count = countTemplateNodes(templates);
  const tip = `${block.description ? `${block.description} ` : ''}(${count} ${count === 1 ? 'element' : 'elements'}). Click to add${draggable ? ', or drag onto the page' : ''}.`;

  return (
    <li className="lme-block">
      <button
        type="button"
        className="lme-block__main"
        title={tip}
        onPointerDown={
          draggable
            ? (event) => drag.begin({ kind: 'block', title: block.title, templates, label: block.title }, event.nativeEvent, 'editor')
            : undefined
        }
        onClick={() => {
          if (actions.insertBlock(block, placement)) onInserted?.();
        }}
      >
        <BlockThumb block={block} />
        {renaming ? null : (
          <span className="lme-block__title">
            <Highlight text={block.title} ranges={ranges} />
          </span>
        )}
      </button>
      {renaming ? (
        <input
          className="lme-input lme-block__rename"
          aria-label={`New name for ${block.title}`}
          defaultValue={block.title}
          autoFocus
          onFocus={(event) => event.target.select()}
          onBlur={(event) => {
            renameUserBlock(block.id, event.target.value);
            setRenaming(false);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') setRenaming(false);
          }}
        />
      ) : null}
      {block.user && !renaming ? (
        <span className="lme-block__tools">
          <button type="button" className="lme-block__tool" aria-label={`Rename block ${block.title}`} title="Rename" onClick={() => setRenaming(true)}>
            <Pencil size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lme-block__tool lme-block__tool--danger"
            aria-label={`Delete block ${block.title}`}
            title="Delete"
            onClick={() => {
              const removed = deleteUserBlock(block.id);
              if (removed) {
                shell.notify({
                  kind: 'info',
                  message: `Block “${removed.title}” deleted.`,
                  action: { label: 'Undo', run: () => restoreUserBlock(removed) },
                });
              }
            }}
          >
            <Trash2 size={12} aria-hidden="true" />
          </button>
        </span>
      ) : null}
    </li>
  );
});

interface BlockListProps {
  /** Where a clicked block goes; `null` is "after the selection". */
  placement: Placement | null;
  variant: 'panel' | 'browser';
  onInserted?(): void;
}

/** The searchable, grouped list of blocks, with the user's own blocks and their import and export. */
export function BlockList({ placement, variant, onInserted }: BlockListProps) {
  const { config, shell } = useEditor();
  const userBlocks = usePref(userBlocksPref);
  const selectedNode = useEditorState((state) => (state.selection?.kind === 'node' ? state.selection.id : null));
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const blocks = useMemo(() => allBlocks(config, userBlocks), [config, userBlocks]);
  const groups = useMemo(() => groupBlocks(blocks, query), [blocks, query]);
  const searching = query.trim() !== '';
  const shown = category && !searching ? groups.filter((group) => group.id === category) : groups;

  const onImport = async (input: HTMLInputElement) => {
    const picked = input.files?.[0];
    input.value = '';
    if (!picked) return;
    let text = '';
    try {
      text = await picked.text();
    } catch {
      shell.notify({ kind: 'error', message: 'The file could not be read.' });
      return;
    }
    const result = importUserBlocks(text);
    if (result.error) shell.notify({ kind: 'error', message: result.error });
    else {
      shell.notify({
        kind: result.added > 0 ? 'success' : 'info',
        message: `${result.added} ${result.added === 1 ? 'block' : 'blocks'} imported${result.skipped ? `, ${result.skipped} skipped` : ''}.`,
      });
    }
  };

  const tools = (
    <div className="lme-blocks__tools">
      <Button
        disabled={!selectedNode}
        title={selectedNode ? 'Save the selected element as a block' : 'Select an element on the page first'}
        onClick={() => selectedNode && shell.open({ kind: 'save-block', nodeId: selectedNode })}
      >
        <BookmarkPlus size={14} aria-hidden="true" />
        Save selection
      </Button>
      <Button variant="ghost" title="Import blocks from a JSON file" onClick={() => file.current?.click()}>
        <Upload size={14} aria-hidden="true" />
        Import
      </Button>
      <Button
        variant="ghost"
        disabled={userBlocks.length === 0}
        title="Export my blocks as a JSON file"
        onClick={() => {
          if (!download('pageloom-blocks.json', exportUserBlocks(userBlocks))) {
            shell.notify({ kind: 'error', message: 'The export could not be started in this browser.' });
          }
        }}
      >
        <Download size={14} aria-hidden="true" />
        Export
      </Button>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        className="lme-sr-only"
        tabIndex={-1}
        aria-label="Import blocks from a JSON file"
        onChange={(event) => void onImport(event.currentTarget)}
      />
    </div>
  );

  return (
    <div className={cx('lme-blocks', `lme-blocks--${variant}`)}>
      <div className="lme-blocks__bar">
        <label className="lme-search">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            className="lme-search__input"
            placeholder="Search blocks"
            aria-label="Search blocks"
            autoFocus={variant === 'browser'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button type="button" className="lme-search__clear" aria-label="Clear the search" onClick={() => setQuery('')}>
              <X size={13} aria-hidden="true" />
            </button>
          ) : null}
        </label>
        {tools}
      </div>
      <div className="lme-blocks__body">
        {variant === 'browser' && groups.length > 0 ? (
          <nav className="lme-blocks__cats" aria-label="Block categories">
            <button type="button" className={cx('lme-blocks__cat', !category && 'lme-is-active')} aria-pressed={!category} onClick={() => setCategory(null)}>
              <span>All blocks</span>
              <span className="lme-count">{groups.reduce((sum, group) => sum + group.blocks.length, 0)}</span>
            </button>
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                className={cx('lme-blocks__cat', category === group.id && 'lme-is-active')}
                aria-pressed={category === group.id}
                onClick={() => setCategory(group.id)}
              >
                <span>{group.title}</span>
                <span className="lme-count">{group.blocks.length}</span>
              </button>
            ))}
          </nav>
        ) : null}
        <div className="lme-blocks__groups">
          {blocks.length === 0 ? (
            <div className="lme-empty lme-empty--block">
              <LayoutTemplate size={22} aria-hidden="true" />
              <p>No blocks yet.</p>
              <p className="lme-muted">
                Select something on the page and choose “Save as block” to reuse it on any page, or import a blocks file.
              </p>
            </div>
          ) : shown.length === 0 ? (
            <div className="lme-empty lme-empty--block">
              <p>No block matches “{query.trim()}”.</p>
              <button type="button" className="lme-btn lme-btn--default" onClick={() => setQuery('')}>
                Clear the search
              </button>
            </div>
          ) : null}
          {shown.map((group) => (
            <section key={group.id} className="lme-blocks__group" aria-label={group.title}>
              <h3 className="lme-blocks__heading">
                <span>{group.title}</span>
                <span className="lme-count">{group.blocks.length}</span>
              </h3>
              {group.id === USER_BLOCK_CATEGORY ? <p className="lme-blocks__note">Saved in this browser.</p> : null}
              <ul className="lme-blocks__grid">
                {group.blocks.map(({ block, ranges }) => (
                  <BlockCard
                    key={`${block.user ? 'u' : 'c'}:${block.id}`}
                    block={block}
                    ranges={ranges}
                    placement={placement}
                    draggable={variant === 'panel'}
                    onInserted={onInserted}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Left panel tab "Blocks". */
export function BlocksPanel() {
  const { shell } = useEditor();
  return (
    <div className="lme-blockspanel">
      <BlockList placement={null} variant="panel" />
      <div className="lme-blockspanel__more">
        <Button onClick={() => shell.open({ kind: 'blocks', placement: null })}>
          <LayoutTemplate size={14} aria-hidden="true" />
          Open the block library
        </Button>
      </div>
    </div>
  );
}

/** The larger browser: categories on the left, bigger previews, click to insert. */
export function BlockBrowser({ placement, onClose }: { placement: Placement | null; onClose(): void }) {
  return (
    <Dialog title="Block library" size="large" onClose={onClose}>
      <BlockList placement={placement} variant="browser" onInserted={onClose} />
    </Dialog>
  );
}

/** Asks for a name, then stores the node as one of the user's blocks. */
export function SaveBlockDialog({ nodeId, onClose }: { nodeId: string; onClose(): void }) {
  const { store, config, shell } = useEditor();
  const node = locate(store.getState().document, nodeId)?.node;
  const [title, setTitle] = useState(node ? nodeTitle(config, node) : '');
  const [description, setDescription] = useState('');
  if (!node) return null;

  const save = () => {
    const current = locate(store.getState().document, nodeId)?.node;
    if (!current || !title.trim()) return;
    const block: UserBlock = addUserBlock(title, current, description);
    onClose();
    shell.setLeftTab('blocks');
    shell.notify({
      kind: 'success',
      message: `Saved “${block.title}” to My blocks.`,
      action: { label: 'Undo', run: () => void deleteUserBlock(block.id) },
    });
  };

  return (
    <Dialog
      title="Save as block"
      size="small"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!title.trim()} onClick={save}>
            Save block
          </Button>
        </>
      }
    >
      <form
        className="lme-fields"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="lme-saveblock__preview">
          <BlockThumb block={{ template: node }} />
        </div>
        <div className="lme-field">
          <div className="lme-field__head">
            <label className="lme-field__label" htmlFor="lme-saveblock-name">
              Block name
            </label>
          </div>
          <input id="lme-saveblock-name" className="lme-input" type="text" autoFocus value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="lme-field">
          <div className="lme-field__head">
            <label className="lme-field__label" htmlFor="lme-saveblock-note">
              Note (optional)
            </label>
          </div>
          <input id="lme-saveblock-note" className="lme-input" type="text" value={description} maxLength={400} onChange={(event) => setDescription(event.target.value)} />
          <p className="lme-field__help">My blocks are kept in this browser. Use Export in the Blocks tab to move them.</p>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
