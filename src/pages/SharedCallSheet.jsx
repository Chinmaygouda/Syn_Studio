import { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Eye, FileWarning, ArrowRight, Loader2 } from 'lucide-react';
import { CallSheetPreview } from '../components/CallSheetPreview.jsx';
import {
  COMPRESSED_V2_PREFIX,
  extractShareTokenFromHash,
  parseAndValidateShareToken,
  parseAndValidateShareTokenAsync,
} from '../utils/shareUtils.js';

export function SharedCallSheet({ hashToken }) {
  const [timeFormat, setTimeFormat] = useState('12h');
  const headerRef = useRef(null);

  useEffect(() => {
    const headerEl = headerRef.current;
    if (!headerEl || typeof document === 'undefined') return undefined;

    const updateHeaderHeight = () => {
      const rectHeight = headerEl.getBoundingClientRect?.().height || 0;
      const height = Math.round(rectHeight || headerEl.offsetHeight || 0);
      if (height > 0) {
        document.documentElement.style.setProperty('--active-header-height', `${height}px`);
      }
    };

    updateHeaderHeight();

    let observer = null;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(updateHeaderHeight);
      observer.observe(headerEl);
    }
    window.addEventListener('resize', updateHeaderHeight);

    return () => {
      if (observer) {
        observer.disconnect();
      }
      window.removeEventListener('resize', updateHeaderHeight);
      document.documentElement.style.removeProperty('--active-header-height');
    };
  }, []);

  const effectiveToken = useMemo(() => {
    if (typeof hashToken === 'string') return hashToken;
    if (typeof window !== 'undefined') {
      return extractShareTokenFromHash(window.location.hash) ?? '';
    }
    return '';
  }, [hashToken]);

  const isCompressedToken = effectiveToken.trim().startsWith(COMPRESSED_V2_PREFIX);

  const syncParsedResult = useMemo(() => {
    if (isCompressedToken) return null;
    return parseAndValidateShareToken(effectiveToken);
  }, [effectiveToken, isCompressedToken]);

  const [asyncParsedResult, setAsyncParsedResult] = useState(null);

  useEffect(() => {
    if (!isCompressedToken) {
      setAsyncParsedResult(null);
      return undefined;
    }

    let cancelled = false;
    setAsyncParsedResult(null);
    parseAndValidateShareTokenAsync(effectiveToken).then((result) => {
      if (!cancelled) {
        setAsyncParsedResult(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [effectiveToken, isCompressedToken]);

  const parsedResult = isCompressedToken ? asyncParsedResult : syncParsedResult;

  const handleOpenEditor = (event) => {
    if (event) event.preventDefault();
    if (typeof window !== 'undefined') {
      window.location.hash = '';
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--ink)] print:bg-white">
      {/* Minimal Read-Only Public Brand Bar */}
      <header ref={headerRef} className="no-print neo-header">
        <div className="mx-auto max-w-5xl px-4 py-3.5 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="#/"
              className="inline-flex items-center gap-2 no-underline text-[var(--ink)]"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 bg-[var(--accent-gold)] border-2 border-[var(--ink)] neo-shadow-sm">
                <Clapperboard className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="brand text-xl sm:text-2xl">SetSync</span>
            </a>

            <span className="neo-badge neo-badge-mint">
              <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Anyone with the link can view · Read-only snapshot</span>
            </span>
          </div>

          <a
            href="#/"
            className="neo-btn neo-btn-gold neo-btn-sm"
          >
            <span>Create Your Own Call Sheet</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>
      </header>

      <main
        id="main-content"
        className="flex-1 mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0"
      >
        {parsedResult === null ? (
          <section
            aria-label="Loading shared call sheet"
            className="mx-auto max-w-2xl mt-6 neo-card p-6 sm:p-8 flex items-center gap-3"
          >
            <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
            <p className="font-display font-bold text-base">Opening shared call sheet...</p>
          </section>
        ) : parsedResult.ok ? (
          <CallSheetPreview
            snapshot={parsedResult.snapshot}
            isPublic={true}
            isOutdated={false}
            timeFormat={timeFormat}
            onToggleTimeFormat={(next) =>
              setTimeFormat(next === '24h' || next === '12h' ? next : '12h')
            }
            onPrint={() => window.print()}
          />
        ) : (
          <section
            aria-labelledby="invalid-share-heading"
            className="mx-auto max-w-2xl mt-6 neo-card p-6 sm:p-8"
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 mb-4 bg-[var(--danger-bg)] text-[var(--danger-ink)] border-2 border-[var(--ink)] text-xs font-bold">
              <FileWarning className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Invalid or Unsupported Call Sheet Link</span>
            </div>

            <h1
              id="invalid-share-heading"
              className="font-display text-2xl sm:text-3xl font-bold mb-3"
            >
              Unable to Open Shared Call Sheet
            </h1>

            <p className="text-[var(--ink)] font-medium mb-3">
              {parsedResult.error ||
                'This shared call sheet link is malformed, incomplete, or uses an unsupported version.'}
            </p>

            <p className="text-sm text-[var(--ink-muted)] mb-6">
              Shared links store the call sheet snapshot directly in the URL. If the link was cut
              off while pasting in chat or email, ask your production coordinator to re-copy the
              complete link or send a PDF copy.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handleOpenEditor()}
                className="neo-btn neo-btn-gold"
              >
                <span>Open SetSync Editor</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default SharedCallSheet;
