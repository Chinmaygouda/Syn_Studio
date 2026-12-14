import { useEffect, useId, useRef } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

const CONFIRM_TONE_CLASSES = {
  danger: 'neo-btn-danger',
  gold: 'neo-btn-gold',
  mint: 'neo-btn-mint',
};

const HEADER_TONE_CLASSES = {
  danger: 'bg-[#ffd8c9] text-[#792b20]',
  gold: 'bg-[#fff1bf] text-[#202720]',
  mint: 'bg-[#c6eadb] text-[#202720]',
};

/**
 * Accessible native <dialog> confirmation modal styled with the VTUMATE Neo-Brutalist palette.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  const handleCancelEvent = (event) => {
    event.preventDefault();
    onCancel?.();
  };

  const handleBackdropClick = (event) => {
    if (event.target === dialogRef.current) {
      onCancel?.();
    }
  };

  const headerToneClass = HEADER_TONE_CLASSES[tone] || HEADER_TONE_CLASSES.danger;
  const confirmToneClass = CONFIRM_TONE_CLASSES[tone] || CONFIRM_TONE_CLASSES.danger;
  const Icon = tone === 'danger' ? AlertTriangle : HelpCircle;

  return (
    <dialog
      ref={dialogRef}
      className="neo-dialog max-w-lg"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={handleCancelEvent}
      onClick={handleBackdropClick}
    >
      <div className="bg-[#fffdf5]">
        <div
          className={`flex items-center justify-between gap-3 px-5 py-3.5 border-b-2 border-[#202720] ${headerToneClass}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="font-display text-lg font-bold truncate">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onCancel?.()}
            className="neo-btn neo-btn-paper neo-btn-sm px-2.5"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <p id={descId} className="text-[15px] leading-relaxed text-[#202720]">
            {message}
          </p>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t-2 border-[#d5d9d0]">
            <button
              type="button"
              onClick={() => onCancel?.()}
              className="neo-btn neo-btn-paper"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={() => onConfirm?.()}
              className={`neo-btn ${confirmToneClass}`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default ConfirmDialog;
