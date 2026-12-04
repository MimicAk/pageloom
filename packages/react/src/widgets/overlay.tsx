import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { ControlField } from '@mimicak/pageloom-core';
import { createPortal } from 'react-dom';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, px, toText } from '../util';
import { Icon, useKit, type WidgetKit } from './kit';
import { FOCUSABLE, safeId, safeTag, tagOptions } from './shared';

function focusable(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => !element.hasAttribute('inert') && element.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * What an open modal layer owes its user: focus moves into it and stays there
 * (Tab wraps around), Escape closes it, the page behind does not scroll, and on
 * closing focus goes back to where it was.
 */
function useDialogBehaviour(open: boolean, panel: RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const element = panel.current;
    if (!element) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const marked = element.querySelector<HTMLElement>('[autofocus],[data-autofocus]');
    (marked ?? focusable(element)[0] ?? element).focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable(element);
      if (items.length === 0) {
        event.preventDefault();
        element.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !element.contains(active);
      if (event.shiftKey && (active === first || active === element || outside)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus();
    };
  }, [open, panel, onClose]);
}

/** Opens the layer when a link to `#<openId>` is followed, so any link or button on the page can be its trigger. */
function useHashTrigger(openId: string, enabled: boolean, onOpen: () => void) {
  useEffect(() => {
    if (!enabled || !openId) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href') ?? '';
      if (href !== `#${openId}`) return;
      event.preventDefault();
      onOpen();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [openId, enabled, onOpen]);
}

interface LayerProps {
  k: WidgetKit;
  open: boolean;
  onClose: () => void;
  title: string;
  showTitle: boolean;
  titleTag: string;
  closeLabel: string;
  closeOnBackdrop: boolean;
  /** Modifier classes of the backdrop and the panel. */
  variant: Array<string | false>;
  style: CSSProperties;
  children: ReactNode;
}

/**
 * The dialog itself. On the live page it is rendered into `document.body` while
 * open. In the editor it is rendered in place and always visible, so that its
 * content can be selected and widgets can be dropped into it.
 */
function Layer({ k, open, onClose, title, showTitle, titleTag, closeLabel, closeOnBackdrop, variant, style, children }: LayerProps) {
  const uid = useId();
  const panel = useRef<HTMLDivElement | null>(null);
  const TitleTag = safeTag(titleTag, 'h2', ['p', 'div']);
  useDialogBehaviour(open && !k.editing, panel, onClose);

  const head = (
    <div className={k.el('header')}>
      <TitleTag id={`${uid}-title`} className={joinClass(k.el('title'), !showTitle && !k.editing && k.sr)} {...k.inline('title')}>
        {title}
      </TitleTag>
      {k.editing ? null : (
        <button type="button" className={k.el('close')} aria-label={closeLabel || 'Close'} onClick={onClose}>
          <Icon name="x" />
        </button>
      )}
    </div>
  );

  if (k.editing) {
    return (
      <div className={k.el('panel', 'inline', ...variant)} style={style} role="group" aria-labelledby={`${uid}-title`}>
        {head}
        <div className={k.el('body')}>{children}</div>
      </div>
    );
  }
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className={k.el('backdrop', ...variant)}
      style={style}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        className={k.el('panel', ...variant)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
      >
        {head}
        <div className={k.el('body')}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

interface TriggerProps {
  k: WidgetKit;
  open: boolean;
  onOpen: () => void;
  text: string;
  icon?: string;
  variant: string;
}

function Trigger({ k, open, onOpen, text, icon, variant }: TriggerProps) {
  return (
    <button
      type="button"
      className={k.el('trigger', variant || 'solid')}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => {
        if (!k.editing) onOpen();
      }}
    >
      {icon ? <Icon name={icon} className={k.el('trigger-icon')} /> : null}
      <span {...k.inline('triggerText')}>{text}</span>
    </button>
  );
}

const TRIGGER_FIELDS: Record<string, ControlField> = {
  showTrigger: { type: 'toggle', label: 'Show a button that opens it' },
  triggerText: { type: 'text', label: 'Button label', inline: true, when: { field: 'showTrigger', truthy: true } },
  triggerIcon: { type: 'icon', label: 'Button icon', when: { field: 'showTrigger', truthy: true } },
  triggerVariant: {
    type: 'select',
    label: 'Button look',
    options: [
      { label: 'Solid', value: 'solid' },
      { label: 'Outline', value: 'outline' },
      { label: 'Text link', value: 'link' },
    ],
    when: { field: 'showTrigger', truthy: true },
  },
  openId: {
    type: 'text',
    label: 'Open from links to',
    placeholder: 'contact',
    description: 'A name without spaces. Any link on the page that points to #name then opens it.',
  },
};

const DIALOG_FIELDS: Record<string, ControlField> = {
  title: { type: 'text', label: 'Title', inline: true, description: 'Names the dialog for screen readers, also when hidden.' },
  showTitle: { type: 'toggle', label: 'Show the title' },
  titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
  closeOnBackdrop: { type: 'toggle', label: 'Close when the page behind is clicked' },
  closeLabel: { type: 'text', label: 'Name of the close button' },
};

interface OverlayBaseProps {
  showTrigger: boolean;
  triggerText: string;
  triggerIcon?: string;
  triggerVariant: 'solid' | 'outline' | 'link';
  openId: string;
  title: string;
  showTitle: boolean;
  titleTag: string;
  closeOnBackdrop: boolean;
  closeLabel: string;
}

function useOverlayState(props: OverlayBaseProps, editing: boolean) {
  const [open, setOpen] = useState(false);
  const onOpen = useCallback(() => setOpen(true), []);
  const onClose = useCallback(() => setOpen(false), []);
  useHashTrigger(safeId(props.openId), !editing, onOpen);
  return { open, onOpen, onClose };
}

// --- modal ---------------------------------------------------------------------

export interface ModalProps extends OverlayBaseProps {
  /** Greatest width of the dialog in px. */
  width: number;
  position: 'center' | 'top';
}

function Modal({ props, rootProps, children }: WidgetProps<ModalProps>) {
  const k = useKit('modal');
  const { open, onOpen, onClose } = useOverlayState(props, k.editing);
  const showTrigger = props.showTrigger !== false;
  return (
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(!showTrigger && !k.editing && 'triggerless'))}>
      {showTrigger ? (
        <Trigger
          k={k}
          open={open}
          onOpen={onOpen}
          text={toText(props.triggerText)}
          icon={props.triggerIcon}
          variant={props.triggerVariant}
        />
      ) : null}
      <Layer
        k={k}
        open={open}
        onClose={onClose}
        title={toText(props.title)}
        showTitle={props.showTitle !== false}
        titleTag={props.titleTag}
        closeLabel={toText(props.closeLabel)}
        closeOnBackdrop={props.closeOnBackdrop !== false}
        variant={[props.position === 'top' ? 'top' : 'center']}
        style={k.vars({ 'mo-width': px(props.width, '560px') })}
      >
        {children}
      </Layer>
    </div>
  );
}

export const modal = defineWidget<ModalProps>({
  type: 'modal',
  title: 'Modal',
  description: 'A button that opens a dialog over the page. Drop the dialog\'s content into it.',
  icon: 'app-window',
  category: 'interactive',
  keywords: ['popup', 'dialog', 'lightbox', 'overlay', 'window'],
  component: Modal,
  container: true,
  controls: [
    { id: 'trigger', title: 'Opening', fields: TRIGGER_FIELDS },
    {
      id: 'dialog',
      title: 'Dialog',
      fields: {
        ...DIALOG_FIELDS,
        width: { type: 'slider', label: 'Width (at most)', min: 280, max: 1200, step: 10, unit: 'px' },
        position: {
          type: 'select',
          label: 'Position',
          options: [
            { label: 'Middle of the screen', value: 'center' },
            { label: 'Near the top', value: 'top' },
          ],
        },
      },
    },
  ],
  defaultProps: {
    showTrigger: true,
    triggerText: 'Open',
    triggerVariant: 'solid',
    openId: '',
    title: 'Dialog title',
    showTitle: true,
    titleTag: 'h2',
    closeOnBackdrop: true,
    closeLabel: 'Close',
    width: 560,
    position: 'center',
  },
  defaultChildren: [{ type: 'text', props: { html: '<p>Put anything in this dialog: text, a form, a video.</p>' } }],
});

// --- off-canvas ----------------------------------------------------------------

export interface OffCanvasProps extends OverlayBaseProps {
  side: 'start' | 'end';
  /** Width of the panel in px (never wider than the screen). */
  width: number;
}

function OffCanvas({ props, rootProps, children }: WidgetProps<OffCanvasProps>) {
  const k = useKit('off-canvas');
  const { open, onOpen, onClose } = useOverlayState(props, k.editing);
  const showTrigger = props.showTrigger !== false;
  return (
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(!showTrigger && !k.editing && 'triggerless'))}>
      {showTrigger ? (
        <Trigger
          k={k}
          open={open}
          onOpen={onOpen}
          text={toText(props.triggerText)}
          icon={props.triggerIcon}
          variant={props.triggerVariant}
        />
      ) : null}
      <Layer
        k={k}
        open={open}
        onClose={onClose}
        title={toText(props.title)}
        showTitle={props.showTitle !== false}
        titleTag={props.titleTag}
        closeLabel={toText(props.closeLabel)}
        closeOnBackdrop={props.closeOnBackdrop !== false}
        variant={[props.side === 'start' ? 'start' : 'end']}
        style={k.vars({ 'oc-width': px(props.width, '360px') })}
      >
        {children}
      </Layer>
    </div>
  );
}

export const offCanvas = defineWidget<OffCanvasProps>({
  type: 'off-canvas',
  title: 'Off-canvas panel',
  description: 'A button that slides a panel in from the side of the screen. Drop the panel\'s content into it.',
  icon: 'panel-right',
  category: 'interactive',
  keywords: ['drawer', 'sidebar', 'slide', 'panel', 'menu', 'sheet'],
  component: OffCanvas,
  container: true,
  controls: [
    { id: 'trigger', title: 'Opening', fields: TRIGGER_FIELDS },
    {
      id: 'panel',
      title: 'Panel',
      fields: {
        ...DIALOG_FIELDS,
        side: {
          type: 'select',
          label: 'Slides in from',
          options: [
            { label: 'The end (right in left-to-right languages)', value: 'end' },
            { label: 'The start', value: 'start' },
          ],
        },
        width: { type: 'slider', label: 'Width', min: 240, max: 720, step: 10, unit: 'px' },
      },
    },
  ],
  defaultProps: {
    showTrigger: true,
    triggerText: 'Open panel',
    triggerIcon: 'panel-right',
    triggerVariant: 'outline',
    openId: '',
    title: 'Panel title',
    showTitle: true,
    titleTag: 'h2',
    closeOnBackdrop: true,
    closeLabel: 'Close',
    side: 'end',
    width: 360,
  },
  defaultChildren: [{ type: 'text', props: { html: '<p>Put anything in this panel: a menu, filters, a form.</p>' } }],
});
