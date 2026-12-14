import {
  Clapperboard,
  Clock,
  Eye,
  FileEdit,
  FolderOpen,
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
 * Row 2: Workspace drawer, Editor/Preview tabs (when snapshot exists), Clear, and Generate CTA.
 */
export function Header({
  statusState = 'draft',
  hasSnapshot = false,
  viewMode = 'editor',
  historyCount = 0,
  timeFormat = '12h',
  onChangeView,
  onOpenWorkspace,
  onToggleTimeFormat,
  onRequestNewShoot,
  onGenerateCallSheet,
}) {
  const status = STATUS_META[statusState] || STATUS_META.draft;
  const nextTimeFormat = timeFormat === '24h' ? '12h' : '24h';

  return (
    <header className="neo-header no-print">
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

        {/* Row 2 (mobile) / Right controls (desktop): Workspace, Tabs, Clear, Generate */}
        <div className="order-3 w-full md:w-auto flex flex-wrap items-center gap-1.5 sm:gap-2.5">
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

          {hasSnapshot && (
            <nav aria-label="Workspace view" className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => onChangeView?.('editor')}
                aria-current={viewMode === 'editor' ? 'page' : undefined}
                className={`neo-nav-pill px-2.5 sm:px-3.5 text-xs sm:text-[0.9375rem] ${
                  viewMode === 'editor' ? 'neo-nav-pill-active' : ''
                }`}
              >
                <FileEdit className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Editor</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeView?.('preview')}
                aria-current={viewMode === 'preview' ? 'page' : undefined}
                className={`neo-nav-pill px-2.5 sm:px-3.5 text-xs sm:text-[0.9375rem] ${
                  viewMode === 'preview' ? 'neo-nav-pill-active' : ''
                }`}
              >
                <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Preview</span>
              </button>
            </nav>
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
        </div>
      </div>
    </header>
  );
}

export default Header;
