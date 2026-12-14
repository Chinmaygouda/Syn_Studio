import { useMemo } from 'react';
import { Clapperboard, Eye, FileWarning, ArrowRight } from 'lucide-react';
import { CallSheetPreview } from '../components/CallSheetPreview.jsx';
import {
  extractShareTokenFromHash,
  parseAndValidateShareToken,
} from '../utils/shareUtils.js';

export function SharedCallSheet({ hashToken }) {
  const effectiveToken = useMemo(() => {
    if (typeof hashToken === 'string') return hashToken;
    if (typeof window !== 'undefined') {
      return extractShareTokenFromHash(window.location.hash) ?? '';
    }
    return '';
  }, [hashToken]);

  const parsedResult = useMemo(
    () => parseAndValidateShareToken(effectiveToken),
    [effectiveToken]
  );

  const handleOpenEditor = (event) => {
    if (event) event.preventDefault();
    if (typeof window !== 'undefined') {
      window.location.hash = '';
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--ink)] print:bg-white">
      {/* Minimal Read-Only Public Brand Bar */}
      <header className="no-print neo-header">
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
        {parsedResult.ok ? (
          <CallSheetPreview
            snapshot={parsedResult.snapshot}
            isPublic={true}
            isOutdated={false}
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
