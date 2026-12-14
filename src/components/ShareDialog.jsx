import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Info,
  Link2,
  Share2,
  X,
} from 'lucide-react';
import { buildShareUrl, buildShareUrlAsync } from '../utils/shareUtils';
import { formatDateDisplay, formatTime12h } from '../utils/timeUtils';

/**
 * Native <dialog> modal that builds a self-contained static share URL for a generated snapshot,
 * supports Clipboard API + selection fallback, optional Web Share API, and clearly explains limits.
 */
export function ShareDialog({ open, snapshot, isOutdated = false, onClose }) {
  const dialogRef = useRef(null);
  const urlInputRef = useRef(null);
  const copyTimerRef = useRef(null);
  const titleId = useId();
  const [copyStatus, setCopyStatus] = useState('idle'); // 'idle' | 'copied' | 'fallback'
  const [shareNote, setShareNote] = useState('');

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
      setCopyStatus('idle');
      setShareNote('');
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const syncShareResult = useMemo(() => {
    if (!open || !snapshot) return null;
    const baseHref =
      typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : 'http://localhost/';
    return buildShareUrl(snapshot, baseHref);
  }, [open, snapshot]);

  const [asyncShareResult, setAsyncShareResult] = useState(null);

  useEffect(() => {
    if (!open || !snapshot) {
      setAsyncShareResult(null);
      return undefined;
    }

    let cancelled = false;
    const baseHref =
      typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : 'http://localhost/';

    buildShareUrlAsync(snapshot, baseHref).then((res) => {
      if (!cancelled) {
        setAsyncShareResult(res);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, snapshot]);

  const shareResult = asyncShareResult ?? syncShareResult;

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCancelEvent = (event) => {
    event.preventDefault();
    onClose?.();
  };

  const handleBackdropClick = (event) => {
    if (event.target === dialogRef.current) {
      onClose?.();
    }
  };

  const scheduleResetCopy = () => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopyStatus('idle');
    }, 2600);
  };

  const handleCopyUrl = async () => {
    if (!shareResult?.ok || !shareResult.url) return;
    setShareNote('');

    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareResult.url);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && urlInputRef.current) {
      try {
        const input = urlInputRef.current;
        input.focus();
        input.select();
        input.setSelectionRange(0, shareResult.url.length);
        copied = Boolean(document.execCommand?.('copy'));
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopyStatus('copied');
      scheduleResetCopy();
    } else {
      setCopyStatus('fallback');
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare || !shareResult?.ok || !shareResult.url) return;
    setShareNote('');
    const title = snapshot?.shoot?.productionName
      ? `${snapshot.shoot.productionName} — Call Sheet`
      : 'SetSync Call Sheet';
    try {
      await navigator.share({
        title,
        text: `Read-only production call sheet for ${snapshot?.shoot?.productionName || 'upcoming shoot'}.`,
        url: shareResult.url,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        return;
      }
      setShareNote('Device share sheet could not complete. Use Copy Link instead.');
    }
  };

  const shootName = snapshot?.shoot?.productionName || 'Untitled Shoot';
  const formattedDate = formatDateDisplay(snapshot?.shoot?.shootDate);
  const formattedCall = formatTime12h(snapshot?.shoot?.generalCallTime);

  return (
    <dialog
      ref={dialogRef}
      className="neo-dialog max-w-2xl"
      aria-labelledby={titleId}
      onCancel={handleCancelEvent}
      onClick={handleBackdropClick}
    >
      <div className="bg-[#fffdf5]">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#f9db65] border-b-2 border-[#202720]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 id={titleId} className="font-display text-lg sm:text-xl font-bold truncate">
              Share Call Sheet
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="neo-btn neo-btn-paper neo-btn-sm px-2.5"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Summary header */}
          <div className="flex flex-wrap items-start justify-between gap-3 p-4 bg-[#f6f3e9] border-2 border-[#202720]">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-[#59645d]">
                Call Sheet Name
              </p>
              <p className="font-display text-lg font-bold text-[#202720] break-words">
                {shootName}
              </p>
              {(formattedDate || formattedCall) && (
                <p className="text-sm text-[#4c574f] mt-0.5">
                  {formattedDate}
                  {formattedDate && formattedCall ? ' · General Call ' : ''}
                  {formattedCall}
                </p>
              )}
            </div>
            <span className="neo-badge neo-badge-mint shrink-0">
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              Anyone with the link can view.
            </span>
          </div>

          {isOutdated && (
            <div className="neo-card-callout p-3.5 flex items-start gap-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#202720]" aria-hidden="true" />
              <p>
                <strong>Pending edits detected:</strong> This link shares your last generated
                snapshot. Regenerate the call sheet first if you want your newest edits included.
              </p>
            </div>
          )}

          {shareResult && !shareResult.ok && (
            <div className="neo-card-danger p-4 space-y-1.5" role="alert">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Share Link Exceeds URL Size Limit</span>
              </div>
              <p className="text-sm">{shareResult.error}</p>
            </div>
          )}

          {shareResult?.ok && (
            <div className="space-y-3">
              {shareResult.warning && (
                <div className="neo-card-callout p-3.5 flex items-start gap-2.5 text-sm" role="status">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>{shareResult.warning}</p>
                </div>
              )}

              <div>
                <label htmlFor="share-public-url" className="neo-label">
                  Read-Only Public Call Sheet URL
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="share-public-url"
                    ref={urlInputRef}
                    type="text"
                    readOnly
                    value={shareResult.url}
                    onFocus={(e) => e.target.select()}
                    className="neo-input font-mono text-xs sm:text-sm bg-[#fffdf5]"
                    aria-label="Shareable public call sheet URL"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className={`neo-btn shrink-0 ${
                      copyStatus === 'copied' ? 'neo-btn-mint' : 'neo-btn-gold'
                    }`}
                  >
                    {copyStatus === 'copied' ? (
                      <>
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" aria-hidden="true" />
                        Copy Link
                      </>
                    )}
                  </button>
                </div>

                {copyStatus === 'fallback' && (
                  <p className="text-sm font-semibold text-[#792b20] mt-2" role="status">
                    Automatic copy was blocked by your browser. The link is selected above—press
                    Ctrl+C (or Cmd+C) to copy it.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#59645d]">
                  Link length: {shareResult.urlLength.toLocaleString()} characters
                </span>

                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="neo-btn neo-btn-mint neo-btn-sm"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                    Share via Device
                  </button>
                )}
              </div>

              {shareNote && (
                <p className="text-sm font-medium text-[#792b20]" role="status">
                  {shareNote}
                </p>
              )}
            </div>
          )}

          {/* Honest architectural limitations */}
          <div className="p-4 bg-[#efe9d6] border-2 border-[#202720] space-y-2">
            <div className="flex items-center gap-2 font-display font-bold text-sm text-[#202720]">
              <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>How SetSync Share Links Work</span>
            </div>
            <ul className="text-xs sm:text-sm text-[#4c574f] space-y-1.5 list-disc pl-5">
              <li>
                <strong>Static snapshot in the link:</strong> The entire read-only call sheet is
                embedded inside the URL itself—no server, account, or cloud database is used.
              </li>
              <li>
                <strong>Updates require a new link:</strong> Editing your shoot later does not
                update previously sent URLs. Regenerate the call sheet and share the new link.
              </li>
              <li>
                <strong>No revocation or private lock:</strong> Anyone with the link can view it;
                avoid including sensitive personal details or private access codes.
              </li>
            </ul>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => onClose?.()}
              className="neo-btn neo-btn-paper"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default ShareDialog;
