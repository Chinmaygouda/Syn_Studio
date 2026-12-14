import { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Clapperboard,
  Clock,
  Eye,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

const STATUS_META = {
  draft: {
    label: 'Draft',
    badgeClass: 'neo-badge',
    dotColor: '#59645d',
  },
  saved: {
    label: 'Saved locally',
    badgeClass: 'neo-badge neo-badge-cream',
    dotColor: '#238764',
  },
  generated: {
    label: 'Generated',
    badgeClass: 'neo-badge neo-badge-mint',
    dotColor: '#238764',
  },
  pending: {
    label: 'Changes pending regeneration',
    badgeClass: 'neo-badge neo-badge-gold',
    dotColor: '#202720',
  },
};

/**
 * Sticky VTUMATE-style header arranged in 2 compact mobile rows while keeping >=44px touch targets:
 * Row 1: SetSync brand + live status pill + 12h/24h time format toggle.
 * Row 2: Workspace drawer, contextual view switch (Preview when in editor; <- Editor when in preview),
 *        Clear, and Generate (or Regenerate only when outdated in preview mode).
 */
export function Header({
  statusState = 'draft',
  hasSnapshot = false,
  isOutdated = false,
  viewMode = 'editor',
  historyCount = 0,
  timeFormat = '12h',
  onChangeView,
  onOpenWorkspace,
  onToggleTimeFormat,
  onRequestNewShoot,
  onGenerateCallSheet,
}) {
  const headerRef = useRef(null);
  const status = STATUS_META[statusState] || STATUS_META.draft;
  const nextTimeFormat = timeFormat === '24h' ? '12h' : '24h';
  const isPreview = viewMode === 'preview';

  useEffect(() => {
    const el = headerRef.current;
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (!el || !root) return undefined;

    const updateHeight = () => {
      const measured = el.getBoundingClientRect?.().height || el.offsetHeight || 0;
      const height = Math.round(measured);
      if (height > 0) {
        root.style.setProperty('--active-header-height', `${height}px`);
      }
    };

    updateHeight();

    let observer = null;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(updateHeight);
      observer.observe(el);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', updateHeight);
    }

    return () => {
      observer?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', updateHeight);
      }
      root.style.removeProperty('--active-header-height');
    };
  }, []);

  return (
    <header ref={headerRef} className="neo-header no-print">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        {/* Row 1 Left: Brand mark + Live Status */}
        <div className="order-1 flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              onChangeView?.('editor');
            }}
            className="inline-flex items-center gap-2 text-[#202720] no-underline shrink-0 focus-visible:outline-3 focus-visible:outline-[#007d68]"
          >
            <span
              className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 bg-[#f9db65] border-2 border-[#202720] neo-shadow-sm shrink-0"
              aria-hidden="true"
            >
              <Clapperboard className="w-4 h-4 sm:w-5 sm:h-5 text-[#202720]" />
            </span>
            <span className="brand text-lg sm:text-2xl font-bold">SetSync</span>
          </a>

          <span
            className={`${status.badgeClass} px-2 py-0.5 text-xs sm:px-2.5 sm:py-1 sm:text-[0.8125rem] max-w-full`}
            role="status"
            aria-live="polite"
            title={`Current status: ${status.label}`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: status.dotColor }}
              aria-hidden="true"
            />
            <span className="truncate">{status.label}</span>
          </span>
        </div>

        {/* Row 1 Right (mobile) / Inline (desktop): Compact 12h / 24h Toggle */}
        <button
          type="button"
          onClick={() => onToggleTimeFormat?.()}
          aria-label={`Time format: ${timeFormat}. Switch to ${nextTimeFormat}`}
          title={`Switch time display to ${nextTimeFormat}`}
          className="order-2 md:ml-auto shrink-0 neo-btn neo-btn-paper neo-btn-sm px-2.5 sm:px-3"
        >
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{timeFormat === '24h' ? '24h' : '12h'}</span>
        </button>

        {/* Row 2 (mobile) / Right controls (desktop) */}
        <div className="order-3 w-full md:w-auto flex flex-wrap items-center gap-1.5 sm:gap-2.5">
          {isPreview && (
            <button
              type="button"
              onClick={() => onChangeView?.('editor')}
              className="neo-nav-pill px-2.5 sm:px-3.5 text-xs sm:text-[0.9375rem]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Editor</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenWorkspace?.()}
            className="neo-btn neo-btn-cream neo-btn-sm px-2.5 sm:px-3 text-xs sm:text-sm"
          >
            <FolderOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Workspace</span>
            {historyCount > 0 && (
              <span className="px-1.5 py-0.5 text-xs font-bold bg-[#fffdf5] border border-[#202720]">
                {historyCount}
              </span>
            )}
          </button>

          {!isPreview && hasSnapshot && (
            <button
              type="button"
              onClick={() => onChangeView?.('preview')}
              className="neo-nav-pill px-2.5 sm:px-3.5 text-xs sm:text-[0.9375rem]"
            >
              <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Preview</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onRequestNewShoot?.()}
            className="neo-btn neo-btn-paper neo-btn-sm px-2.5 sm:px-3 text-xs sm:text-sm"
          >
            <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="sm:hidden">Clear</span>{' '}
              <span className="hidden sm:inline">New Shoot / Clear</span>
            </span>
          </button>

          {!isPreview && (
            <button
              type="button"
              onClick={() => onGenerateCallSheet?.()}
              className="neo-btn neo-btn-gold border-[3px] neo-shadow-md px-3 sm:px-4 text-xs sm:text-[0.9375rem]"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="sm:hidden">Generate</span>{' '}
                <span className="hidden sm:inline">Generate Call Sheet</span>
              </span>
            </button>
          )}

          {isPreview && isOutdated && (
            <button
              type="button"
              onClick={() => onGenerateCallSheet?.()}
              className="neo-btn neo-btn-gold border-[3px] neo-shadow-md px-3 sm:px-4 text-xs sm:text-[0.9375rem]"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Regenerate</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
