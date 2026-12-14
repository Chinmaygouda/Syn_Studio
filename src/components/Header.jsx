import { Clapperboard, Eye, FileEdit, RotateCcw, Sparkles } from 'lucide-react';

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
 * Sticky full-bleed VTUMATE-style header with SetSync branding, live persistence/generation
 * status pill, Editor/Preview view tabs, New Shoot / Clear action, and Generate Call Sheet CTA.
 */
export function Header({
  statusState = 'draft',
  hasSnapshot = false,
  viewMode = 'editor',
  onChangeView,
  onRequestNewShoot,
  onGenerateCallSheet,
}) {
  const status = STATUS_META[statusState] || STATUS_META.draft;

  return (
    <header className="neo-header no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Brand mark + Live Status */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              onChangeView?.('editor');
            }}
            className="inline-flex items-center gap-2.5 text-[#202720] no-underline focus-visible:outline-3 focus-visible:outline-[#007d68]"
          >
            <span
              className="inline-flex items-center justify-center w-10 h-10 bg-[#f9db65] border-2 border-[#202720] neo-shadow-sm shrink-0"
              aria-hidden="true"
            >
              <Clapperboard className="w-5 h-5 text-[#202720]" />
            </span>
            <span className="brand text-xl sm:text-2xl font-bold">SetSync</span>
          </a>

          <span
            className={`${status.badgeClass} shrink-0`}
            role="status"
            aria-live="polite"
            title={`Current status: ${status.label}`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: status.dotColor }}
              aria-hidden="true"
            />
            <span>{status.label}</span>
          </span>
        </div>

        {/* Right: Responsive wrap controls (no hamburger menu, >=44px touch targets) */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full md:w-auto justify-start md:justify-end">
          {hasSnapshot && (
            <nav aria-label="Workspace view" className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeView?.('editor')}
                aria-current={viewMode === 'editor' ? 'page' : undefined}
                className={`neo-nav-pill ${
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
                className={`neo-nav-pill ${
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
            className="neo-btn neo-btn-paper neo-btn-sm"
          >
            <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New Shoot / Clear</span>
          </button>

          <button
            type="button"
            onClick={() => onGenerateCallSheet?.()}
            className="neo-btn neo-btn-gold border-[3px] neo-shadow-md"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Generate Call Sheet</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export default Header;

