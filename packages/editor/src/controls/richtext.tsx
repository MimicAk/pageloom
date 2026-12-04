import { useEffect, useRef, useState, type ReactNode } from 'react';
import { sanitizeHtml, sanitizeUrl } from '@mimicak/pageloom-core';
import { Bold, Eraser, Italic, Link as LinkIcon, List, ListOrdered, Underline, Unlink } from 'lucide-react';
import type { ControlProps } from '../context';
import { cx } from '../ui';

interface Command {
  id: string;
  label: string;
  icon: ReactNode;
  command: string;
  argument?: string;
}

const COMMANDS: Command[] = [
  { id: 'bold', label: 'Bold', icon: <Bold size={14} aria-hidden="true" />, command: 'bold' },
  { id: 'italic', label: 'Italic', icon: <Italic size={14} aria-hidden="true" />, command: 'italic' },
  { id: 'underline', label: 'Underline', icon: <Underline size={14} aria-hidden="true" />, command: 'underline' },
  { id: 'ul', label: 'Bulleted list', icon: <List size={14} aria-hidden="true" />, command: 'insertUnorderedList' },
  { id: 'ol', label: 'Numbered list', icon: <ListOrdered size={14} aria-hidden="true" />, command: 'insertOrderedList' },
];

const BLOCKS = [
  { value: 'p', label: 'Paragraph' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
  { value: 'h4', label: 'Heading 4' },
  { value: 'blockquote', label: 'Quote' },
];

/** Small rich text field: a `contenteditable` area and a toolbar. Emits sanitised HTML. */
export function RichTextControl({ id, field, value, onChange }: ControlProps<string>) {
  const area = useRef<HTMLDivElement>(null);
  const emitted = useRef<string | null>(null);
  const [linking, setLinking] = useState<{ href: string; range: Range | null } | null>(null);
  const [active, setActive] = useState<Record<string, boolean>>({});
  const html = typeof value === 'string' ? value : '';

  // Write the value into the DOM only when it changed from outside (undo, another control),
  // never while echoing the user's own typing: that would move the caret.
  useEffect(() => {
    const element = area.current;
    if (!element || emitted.current === html) return;
    emitted.current = html;
    element.innerHTML = sanitizeHtml(html);
  }, [html]);

  const emit = () => {
    const element = area.current;
    if (!element) return;
    const empty = (element.textContent ?? '').trim() === '' && !element.querySelector('img,hr');
    const next = empty ? '' : sanitizeHtml(element.innerHTML);
    if (next === emitted.current) return;
    emitted.current = next;
    onChange(next === '' ? undefined : next);
  };

  const refreshActive = () => {
    const doc = area.current?.ownerDocument;
    if (!doc || typeof doc.queryCommandState !== 'function') return;
    const next: Record<string, boolean> = {};
    for (const item of COMMANDS) {
      try {
        next[item.id] = doc.queryCommandState(item.command);
      } catch {
        next[item.id] = false;
      }
    }
    setActive(next);
  };

  const run = (command: string, argument?: string) => {
    const element = area.current;
    if (!element) return;
    element.focus();
    element.ownerDocument.execCommand?.(command, false, argument);
    emit();
    refreshActive();
  };

  const currentRange = (): Range | null => {
    const selection = area.current?.ownerDocument.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return area.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
  };

  const startLink = () => {
    const range = currentRange();
    const node = range?.commonAncestorContainer;
    const element = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
    setLinking({ href: element?.closest('a')?.getAttribute('href') ?? '', range });
  };

  const applyLink = () => {
    if (!linking) return;
    const element = area.current;
    const href = sanitizeUrl(linking.href.trim());
    setLinking(null);
    if (!element) return;
    element.focus();
    if (linking.range) {
      const selection = element.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(linking.range);
    }
    element.ownerDocument.execCommand?.(href ? 'createLink' : 'unlink', false, href || undefined);
    emit();
  };

  return (
    <div className="lme-rich">
      <div className="lme-rich__toolbar" role="toolbar" aria-label="Text formatting">
        <select
          className="lme-input lme-select lme-rich__block"
          aria-label="Text style"
          value=""
          onChange={(event) => {
            if (event.target.value) run('formatBlock', `<${event.target.value}>`);
          }}
        >
          <option value="">Style…</option>
          {BLOCKS.map((block) => (
            <option key={block.value} value={block.value}>
              {block.label}
            </option>
          ))}
        </select>
        {COMMANDS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cx('lme-iconbtn lme-iconbtn--small', active[item.id] && 'lme-is-active')}
            aria-label={item.label}
            aria-pressed={!!active[item.id]}
            title={item.label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(item.command, item.argument)}
          >
            {item.icon}
          </button>
        ))}
        <button type="button" className="lme-iconbtn lme-iconbtn--small" aria-label="Link" title="Link" onMouseDown={(event) => event.preventDefault()} onClick={startLink}>
          <LinkIcon size={14} aria-hidden="true" />
        </button>
        <button type="button" className="lme-iconbtn lme-iconbtn--small" aria-label="Remove link" title="Remove link" onMouseDown={(event) => event.preventDefault()} onClick={() => run('unlink')}>
          <Unlink size={14} aria-hidden="true" />
        </button>
        <button type="button" className="lme-iconbtn lme-iconbtn--small" aria-label="Clear formatting" title="Clear formatting" onMouseDown={(event) => event.preventDefault()} onClick={() => run('removeFormat')}>
          <Eraser size={14} aria-hidden="true" />
        </button>
      </div>
      {linking ? (
        <form
          className="lme-rich__link"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            applyLink();
          }}
        >
          <input
            className="lme-input"
            type="text"
            autoFocus
            aria-label="Link address"
            placeholder="https://… (leave empty to remove the link)"
            value={linking.href}
            onChange={(event) => setLinking({ ...linking, href: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setLinking(null);
              }
            }}
          />
          <button type="submit" className="lme-btn lme-btn--primary">
            Apply
          </button>
        </form>
      ) : null}
      <div
        ref={area}
        id={id}
        className="lme-rich__area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-labelledby={`${id}__label`}
        data-placeholder={field.placeholder ?? ''}
        onInput={emit}
        onBlur={emit}
        onKeyUp={refreshActive}
        onMouseUp={refreshActive}
        onPaste={(event) => {
          // Pasted markup from other apps carries styles and classes: keep the text only.
          const text = event.clipboardData.getData('text/plain');
          if (!text) return;
          event.preventDefault();
          area.current?.ownerDocument.execCommand?.('insertText', false, text);
        }}
      />
    </div>
  );
}
