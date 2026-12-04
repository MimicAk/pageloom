import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { icons, X, type LucideIcon } from 'lucide-react';
import { highlightParts, type Range } from './fuzzy';
import { sectionsPref, setSectionOpen, usePref } from './prefs';
import { iconKey } from './selectors';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const iconMap = icons as unknown as Record<string, LucideIcon | undefined>;

/** Renders a lucide icon by its kebab-case name; a neutral square when the name is unknown. */
export function NamedIcon({ name, size = 16 }: { name?: string; size?: number }) {
  const Icon = name ? iconMap[iconKey(name)] : undefined;
  if (!Icon) return <span className="lme-icon-fallback" style={{ width: size, height: size }} aria-hidden="true" />;
  return <Icon size={size} aria-hidden="true" />;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  children: ReactNode;
}

/** Square button with only an icon; `label` is its accessible name and tooltip. */
export function IconButton({ label, active, className, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      className={cx('lme-iconbtn', active && 'lme-is-active', className)}
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      {...rest}
    >
      {children}
    </button>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
}

export function Button({ variant = 'default', className, children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx('lme-btn', `lme-btn--${variant}`, className)} {...rest}>
      {children}
    </button>
  );
}

interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'small' | 'medium' | 'large';
}

/** Modal dialog on the native `<dialog>` element (focus trap and Escape come with it). */
export function Dialog({ title, onClose, children, footer, size = 'medium' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useReturnFocus();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') {
      try {
        dialog.showModal();
        return;
      } catch {
        /* fall through to the non-modal form */
      }
    }
    dialog.setAttribute('open', '');
  }, []);

  return (
    <dialog
      ref={ref}
      className={cx('lme-dialog', `lme-dialog--${size}`)}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="lme-dialog__panel">
        <header className="lme-dialog__header">
          <h2 id={titleId} className="lme-dialog__title">
            {title}
          </h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </IconButton>
        </header>
        <div className="lme-dialog__body">{children}</div>
        {footer ? <footer className="lme-dialog__footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
  onSelect(): void;
}

interface MenuProps {
  items: MenuItem[];
  x: number;
  y: number;
  label: string;
  onClose(): void;
}

/** Floating menu at a point of the editor window. Arrow keys move, Enter activates, Escape closes. */
export function Menu({ items, x, y, label, onClose }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const box = menu.getBoundingClientRect();
    const view = menu.ownerDocument.defaultView ?? window;
    setPosition({
      left: Math.max(8, Math.min(x, view.innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(y, view.innerHeight - box.height - 8)),
    });
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    const close = (event: Event) => {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', close, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <div
      ref={ref}
      className="lme-menu"
      role="menu"
      aria-label={label}
      style={{ left: position.left, top: position.top }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          className={cx(
            'lme-menu__item',
            item.danger && 'lme-menu__item--danger',
            item.separatorBefore && 'lme-menu__item--separated',
          )}
          disabled={item.disabled}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
        >
          <span className="lme-menu__icon">{item.icon}</span>
          <span className="lme-menu__label">{item.label}</span>
          {item.shortcut ? <kbd className="lme-menu__shortcut">{item.shortcut}</kbd> : null}
        </button>
      ))}
    </div>
  );
}

export interface TabDef<T extends string> {
  id: T;
  label: string;
}

interface TabsProps<T extends string> {
  tabs: Array<TabDef<T>>;
  value: T;
  onChange(value: T): void;
  label: string;
  /** Prefix for the tab and panel ids: tab `<idBase>-tab-<id>`, panel `<idBase>-panel-<id>`. */
  idBase: string;
}

/** Tab list with roving focus (arrow keys). The caller renders the panel. */
export function Tabs<T extends string>({ tabs, value, onChange, label, idBase }: TabsProps<T>) {
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const at = tabs.findIndex((tab) => tab.id === value);
    const next = tabs[(at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    if (!next) return;
    onChange(next.id);
    event.currentTarget.querySelector<HTMLElement>(`#${CSS.escape(`${idBase}-tab-${next.id}`)}`)?.focus();
  };
  return (
    <div className="lme-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`${idBase}-tab-${tab.id}`}
          aria-selected={tab.id === value}
          aria-controls={`${idBase}-panel-${tab.id}`}
          tabIndex={tab.id === value ? 0 : -1}
          className={cx('lme-tabs__tab', tab.id === value && 'lme-is-active')}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Collapsible section of a panel. With `persistKey` the open state is
 * remembered in this browser; `forceOpen` keeps it open (while filtering).
 */
export function Section({
  title,
  children,
  defaultOpen = true,
  aside,
  persistKey,
  forceOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  aside?: ReactNode;
  persistKey?: string;
  forceOpen?: boolean;
}) {
  const stored = usePref(sectionsPref);
  const [local, setLocal] = useState(defaultOpen);
  const remembered = persistKey ? (stored[persistKey] ?? defaultOpen) : local;
  const open = forceOpen || remembered;
  const id = useId();
  return (
    <section className={cx('lme-section', open && 'lme-is-open')}>
      <h3 className="lme-section__heading">
        <button
          type="button"
          className="lme-section__toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            if (persistKey) setSectionOpen(persistKey, !remembered);
            else setLocal(!remembered);
          }}
        >
          <span className="lme-section__chevron" aria-hidden="true" />
          <span className="lme-section__title">{title}</span>
        </button>
        {aside}
      </h3>
      {open ? (
        <div className="lme-section__body" id={id}>
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** A callback whose identity never changes but which always calls the latest function. */
export function useEvent<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
  const ref = useRef(handler);
  useLayoutEffect(() => {
    ref.current = handler;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

/** Puts the focus back where it was when the component that calls this goes away (dialogs, popovers). */
export function useReturnFocus(): void {
  useLayoutEffect(() => {
    const previous = typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null);
    return () => {
      if (!previous || previous === document.body || !previous.isConnected) return;
      // After the unmount, so the element is not inside something that is being removed.
      const restore = () => {
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) return;
        try {
          previous.focus({ preventScroll: true });
        } catch {
          /* the element can no longer take focus */
        }
      };
      if (typeof queueMicrotask === 'function') queueMicrotask(restore);
      else restore();
    };
  }, []);
}

/** A text with the matched stretches of a search marked. */
export function Highlight({ text, ranges }: { text: string; ranges?: Range[] }) {
  if (!ranges || ranges.length === 0) return <>{text}</>;
  return (
    <>
      {highlightParts(text, ranges).map((part, index) =>
        part.match ? (
          <mark key={index} className="lme-mark">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

interface ResizeHandleProps {
  /** Which panel the handle resizes: dragging away from that panel makes it wider. */
  side: 'left' | 'right';
  label: string;
  width: number;
  min: number;
  max: number;
  onResize(width: number): void;
  onReset(): void;
}

/**
 * Drag handle on the inner edge of a side panel. Pointer drag resizes,
 * double-click (or Enter) resets, arrow keys resize in steps.
 */
export function ResizeHandle({ side, label, width, min, max, onResize, onReset }: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const live = useRef({ width, onResize });
  live.current = { width, onResize };
  const sign = side === 'left' ? 1 : -1;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const root = handle.closest('.lme-root');
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startWidth = live.current.width;
    let frame = 0;
    let pending = startWidth;
    try {
      handle.setPointerCapture(pointerId);
    } catch {
      /* keep going without capture */
    }
    root?.setAttribute('data-resizing', '');
    setDragging(true);
    const flush = () => {
      frame = 0;
      live.current.onResize(pending);
    };
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      pending = Math.min(max, Math.max(min, startWidth + (move.clientX - startX) * sign));
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      if (frame) cancelAnimationFrame(frame);
      live.current.onResize(pending);
      root?.removeAttribute('data-resizing');
      setDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    let next: number | null = null;
    if (event.key === 'ArrowLeft') next = width - step * sign;
    else if (event.key === 'ArrowRight') next = width + step * sign;
    else if (event.key === 'Home') next = min;
    else if (event.key === 'End') next = max;
    else if (event.key === 'Enter') {
      event.preventDefault();
      onReset();
      return;
    }
    if (next === null) return;
    event.preventDefault();
    onResize(Math.min(max, Math.max(min, next)));
  };

  return (
    <div
      className={cx('lme-resizer', `lme-resizer--${side}`, dragging && 'lme-is-dragging')}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={`${label}. Drag to resize, double-click to reset.`}
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
