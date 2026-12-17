import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useStore } from '../store';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animated number (count-up) for dashboard values. */
export function useAnimated(value: number, ms = 700): number {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduced()) {
      setV(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - (1 - k) ** 3;
      const cur = a + (value - a) * e;
      setV(cur);
      from.current = cur;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return v;
}

/** Progress ring. `value` 0..1 (values above 1 show an overflow arc). */
export function Ring({ size, stroke, value, color, gradient, track }: { size: number; stroke: number; value: number; color: string; gradient?: [string, string]; track?: string }) {
  const id = useId().replace(/:/g, '');
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(t);
  }, [value]);
  const main = Math.min(1, Math.max(0, shown));
  const over = Math.min(1, Math.max(0, shown - 1));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)', display: 'block' }} aria-hidden="true">
      {gradient && (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={gradient[0]} />
            <stop offset="1" stopColor={gradient[1]} />
          </linearGradient>
        </defs>
      )}
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track ?? 'var(--fill)'} strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={gradient ? `url(#${id})` : color} strokeWidth={stroke}
        strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - main)}
        style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(.2,.8,.2,1)' }}
      />
      {over > 0 && (
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bad)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - over)} opacity={0.9}
          style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(.2,.8,.2,1)' }}
        />
      )}
    </svg>
  );
}

/** Bottom sheet with backdrop, Escape/backdrop to close and a closing animation. */
export function Sheet({ title, onClose, children, footer, full, headRight }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; full?: boolean; headRight?: ReactNode }) {
  const [closing, setClosing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => {
    if (reduced()) return onClose();
    setClosing(true);
    window.setTimeout(onClose, 220);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Portal to <body>: an ancestor with a transform/animation would otherwise become the
  // containing block of position:fixed and the sheet would not stick to the screen.
  return createPortal(
    <>
      <div className={`backdrop${closing ? ' closing' : ''}`} onClick={close} />
      <div className={`sheet${full ? ' full' : ''}${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
        <div className="sheet-grab" />
        <div className="sheet-head">
          <h2>{title}</h2>
          {headRight}
          <button className="icon-btn" onClick={close} aria-label="Schließen">
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} aria-pressed={o.v === value} onClick={() => onChange(o.v)} type="button">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ToastView() {
  const { toast, setToast } = useStore();
  if (!toast) return null;
  return (
    <div className="toast" role="status" key={toast.id}>
      <span>{toast.msg}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.fn();
            setToast(null);
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

/** In-app confirm dialog (window.confirm is blocked in some installed PWAs). */
export function Confirm({ title, text, confirmLabel, danger, requireWord, onConfirm, onClose }: { title: string; text: ReactNode; confirmLabel: string; danger?: boolean; requireWord?: string; onConfirm: () => void; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const ok = !requireWord || typed.trim().toUpperCase() === requireWord;
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="note" style={{ fontSize: 15, color: 'var(--ink2)', marginBottom: 14 }}>{text}</div>
      {requireWord && (
        <label className="field">
          <span>Zur Bestätigung „{requireWord}“ eingeben</span>
          <input id="confirm-word" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" />
        </label>
      )}
      <div className="grid2">
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={!ok} onClick={() => { onConfirm(); onClose(); }}>
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
