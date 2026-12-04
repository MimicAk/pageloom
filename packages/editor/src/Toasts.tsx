import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Info, OctagonAlert, X } from 'lucide-react';
import { useEditor, useShell } from './context';
import type { Toast } from './shell';
import { cx } from './ui';

function ToastItem({ toast }: { toast: Toast }) {
  const { shell } = useEditor();
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.duration ?? (toast.action ? 7000 : 4000));

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = setTimeout(() => shell.dismiss(toast.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(1200, remaining.current - (Date.now() - started));
    };
  }, [paused, shell, toast.id]);

  const Icon = toast.kind === 'success' ? CircleCheck : toast.kind === 'error' ? OctagonAlert : Info;
  return (
    <li
      className={cx('lme-toast', `lme-toast--${toast.kind}`)}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon size={15} aria-hidden="true" className="lme-toast__icon" />
      <span className="lme-toast__text">{toast.message}</span>
      {toast.action ? (
        <button
          type="button"
          className="lme-toast__action"
          onClick={() => {
            toast.action?.run();
            shell.dismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      ) : null}
      <button type="button" className="lme-toast__close" aria-label="Dismiss this message" onClick={() => shell.dismiss(toast.id)}>
        <X size={13} aria-hidden="true" />
      </button>
    </li>
  );
}

/** Short messages about what just happened, bottom centre, with an action (usually Undo) where one applies. */
export function Toasts() {
  const toasts = useShell((state) => state.toasts);
  return (
    <div className="lme-toasts" role="status" aria-live="polite" aria-atomic="false" aria-label="Notifications">
      <ul className="lme-toasts__list">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} />
        ))}
      </ul>
    </div>
  );
}
