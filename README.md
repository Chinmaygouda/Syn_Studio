# SetSync — Film Production Call Sheet Generator

> [!TIP]
> **Live Application:** **[https://setsyn.vercel.app/](https://setsyn.vercel.app/)** — Try the Coordinator Editor, AI Photo/Text Import, Public Share Links, and One-Click PDF Export live on Vercel.

## 1. Project Title

**SetSync — Film Production Call Sheet Generator**

A browser-based, zero-backend film production workspace that captures shoot details, scenes, and cast schedules once, automatically generates a structured, printable call sheet, and creates self-contained read-only share links for cast and crew.

---

## 2. Project Overview

SetSync streamlines single-day shoot coordination for student filmmakers, indie crews, and assistant directors. Instead of reformatting spreadsheets or word-processor templates every time a scene time or actor reporting time changes, coordinators enter structured production data in a local-first editor, preview a formatted call sheet document, print or save it to PDF, and distribute a static read-only `#/share/...` URL with no accounts, servers, or databases required.

---

## 3. Problem Statement

On independent and fast-moving film sets, call sheet creation often breaks down across disconnected tools:

- **Duplicate manual entry & drift**: Shoot date, general call time, scene schedule, cast calls, and addresses are copied between notes and documents, causing conflicting times when a single scene shifts.
- **Chronological sorting errors**: Scenes and actors are added in script or availability order rather than shoot order, making manual re-sorting tedious and error-prone.
- **Confusing call vs. shooting times**: Cast members routinely confuse general production call time with scene shooting times and their individual reporting times.
- **Sharing friction & privacy leaks**: Sharing editable docs risks accidental edits by recipients or requires logins, while exporting static files for every minor revision slows down pre-production communication.

---

## 4. Solution

SetSync unifies data entry, deterministic scheduling, document generation, and static read-only sharing inside a single client-side React application:

- **Single source of truth**: Production details, scenes, and cast assignments live in one validated draft (`schemaVersion: 1`) stored locally in the browser.
- **Automatic chronological resolution**: Scenes and cast members are sorted independently in chronological 24-hour time order and rendered in 12-hour AM/PM display format with timezone-safe `YYYY-MM-DD` calendar parsing.
- **Immutable generated snapshots**: Generating a call sheet produces a resolved snapshot (`buildCallSheetSnapshot`) with explicit staleness detection (`computeDraftSignature`), alerting the coordinator whenever draft edits are pending regeneration.
- **Self-contained static share links**: Snapshots are encoded as unpadded UTF-8 Base64URL payloads in the URL hash (`#/share/<token>`) and opened in an isolated read-only viewer (`SharedCallSheet`) that never reads or writes `localStorage`.

---

## 5. Main Features

- **VTUMATE-Inspired Editorial Neo-Brutalist Design**: High-contrast warm paper aesthetic (`#f6f3e9` canvas, `#fffdf5` cards, `#202720` 2px/3px borders, sharp corners with hard offset shadows, `#f9db65` gold primary CTAs, `#c6eadb` mint share actions, `#fff1bf` callout highlights, `Space Grotesk` display headings, `DM Sans` body typography, `>=44px` touch targets, and `prefers-reduced-motion` support).
- **Production Details Editor (`ShootDetailsForm`) & On-Demand Demo (`Dashboard`)**: Captures required production name, shoot date, general call time, main shooting location, complete main address, and optional production contact name/phone with live `formatDateDisplay` and `formatTimeDisplay` previews. Includes a collapsible **`+ Logistics, Safety & Issuer Info`** panel (`issuerName`, `issuerRole`, `shootDay`, `parkingInfo`, `hospitalInfo`, `productionNotes`). Starts cleanly empty on load (`createEmptyDraft()`), with an explicit **Load Demo Shoot** button (`ConfirmDialog`-guarded when edits exist) to test the full workflow immediately.
- **Slide-Out Workspace Drawer (`WorkspaceDrawer`)**: Accessible via the header **Workspace** button:
  - **Saved Shoots (`Upcoming Shoots` & `Previous Sheets`)**: Automatically partitions saved shoots (`setsync_history_v1`, up to 20 entries) against `getTodayLocalIsoDate()` into **Upcoming Shoots** and **Previous Sheets**, supporting `Save Current Shoot to History`, `Open`, `Preview`, `Duplicate`, and `Delete`.
  - **Studio Preferences (`setsync_prefs_v1`)**: Stores default `Prepared By (Name)`, `Role`, and preferred `12h / 24h` time display format across sessions.
  - **JSON Backup & Quick Tools**: Supports `Export .json` (`exportDraftJson`) and `Import .json` (`importDraftFromJson`) for cross-device portable backups alongside quick actions.
- **Global `12h / 24h` Time Display Toggle**: Available in both the editor `Header` (persisted in Studio Preferences) and the `CallSheetPreview` / `SharedCallSheet` action bar so coordinators and crew can switch between 12-hour AM/PM and 24-hour `HH:mm` formats without altering underlying stored 24-hour times.
- **Chronological Scene Schedule (`SceneManager` & `SceneForm`)**: Supports adding, editing, and deleting scenes with duplicate scene-number detection (case- and whitespace-insensitive via `normalizeSceneNumber`) and a **Use Main Shooting Location** toggle that automatically disables separate location inputs and resolves to the main shoot location/address, or requires explicit off-site location and address details when unchecked.
- **AI Paper/Photo & Plain-Text Schedule Importer (`SceneImportDialog` & `api/extract-schedule.js`)**:
  - **Photo / Paper Sheet (AI)**: Upload or capture a photo of a paper call sheet/schedule; an HTML5 canvas helper resizes/compresses it client-side (`maxDimension = 1280`, minimum `32px`, JPEG `0.82`) and posts to the server-side `/api/extract-schedule` endpoint using Groq's multimodal vision model (`qwen/qwen3.8-27b`, with automatic fallback across `meta-llama/llama-4-scout-17b-16e-instruct`, `meta-llama/llama-4-maverick-17b-128e-instruct`, and dynamic `GET /v1/models` discovery on `400`/`403`/`404`/`429`).
  - **Paste Text**: Keeps the deterministic, offline, rule-based (non-AI) parser (`parsePlainTextScenes`) supporting formats like `Scene 01 - Hero introduction - 08:00 AM`, `01 | Hero meets villain | 9:30 AM`, and `Scene 3: Chase sequence (14:00)`, alongside an optional **Smart AI Parse** button powered by `openai/gpt-oss-120b` (with automatic fallback across `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `allam-2-7b`, and dynamic `/v1/models` discovery on `400`/`403`/`404`/`429`).
  - **Unified Review Screen**: Normalizes extracted Production Details, Scenes (with Valid / Duplicate / Invalid status checks), and Cast entries via `normalizeAiScheduleExtraction()` so coordinators review and select only verified items before applying them to the shoot.
- **Independent Cast & Talent Scheduling (`CastManager` & `CastForm`)**: Tracks actor name, character name, individual reporting time, and optional multi-select scene assignments. Cast members sort independently by `callTime`, and deleting a scene automatically prunes its ID from every cast member's `sceneIds`.
- **Printable Call Sheet Document & 1-Click PDF Export (`CallSheetPreview` & `pdfExport.js`)**: Renders Sections A–E (Production Header with `shootDay` pill & `Issued by` attribution, **Production & Safety Notices**, Daily Shooting Schedule with auto-derived **Required Cast** column on desktop/print and mobile cards, Cast Reporting Schedule, Location & Logistics Information with deduplicated off-site locations plus **Parking / Base Camp** & **Nearest Hospital / Emergency** cards, and Important Schedule Information callout) in responsive desktop tables and mobile stacked cards. Includes both a direct 1-click **Download PDF** action (`src/utils/pdfExport.js` powered by `jsPDF` + `jspdf-autotable`) and a browser **Print** button (`window.print()`) across Editor Preview and Read-Only `#/share/...` views.
- **In-a-Hurry Urgent On-Set Briefing & Quick Lookup (`CallSheetPreview`)**: Speeds up on-set lookup in both Coordinator Preview and Read-Only `SharedCallSheet` views without altering printed output:
  - **Production Header Urgent Badges**: Surfaces the **First Scene** roll time (`First Scene: <time> (Sc. <num>)`) alongside an off-site unit pill (`All at main venue` vs `<N> off-site unit(s)`).
  - **One-Tap Copy Address Buttons**: `.no-print` `>=44px` **Copy Address** controls (Clipboard API with textarea `document.execCommand('copy')` fallback and `"Copied!"` confirmation) on main and off-site venue cards.
  - **In a Hurry? Find Your Call & Location Bar**: Quick-lookup strip with hash-safe section jumps (`Schedule`, `Cast`, `Locations`) preserving `#/share/...` routes and clickable cast filter pills (`All` or `Actor (Character)`) that render a high-contrast **Urgent Call Briefing** card (report time, role, first assigned scene/time, and reporting venue/address) while keeping all schedule rows intact in `@media print` (`hidden print:table-row`).
- **Read-Only Public Viewer & Safe Error States (`SharedCallSheet`)**: Decodes and validates `#/share/<token>` links cleanly, blocks all edit/add/delete/regenerate controls, and shows graceful recovery cards for malformed, truncated, empty, or unsupported-version links.

---

## 6. Application Workflow

1. **Enter Production Details**: Fill in the project name, shoot date, general call time, main location, main address, and optional coordinator contact info.
2. **Build the Scene Schedule**: Add scenes individually via `SceneForm`, or click **Import Photo / Text** (`SceneImportDialog`) to extract Production Details, Scenes, and Cast from a paper schedule photo / messy notes (AI) or parse structured lines offline via rule-based matching. Toggle off-site locations per scene as needed; SetSync sorts scenes chronologically.
3. **Add Cast & Talent (Optional)**: Add actors with characters, individual reporting times, and assigned scene checkboxes; SetSync sorts cast independently by reporting time.
4. **Generate Call Sheet**: Click **Generate Call Sheet**. SetSync validates the draft (`validateForGeneration` requires valid shoot details, at least 1 scene, and no open unsubmitted scene/cast edits; 0 cast members is allowed) and switches to the formatted Preview view.
5. **Edit & Regenerate**: Returning to the Editor and modifying any field updates the header status badge to **Changes pending regeneration** and displays a regeneration banner in Preview until **Regenerate Call Sheet** updates the snapshot.
6. **Print or Share**: Use **Print / Save as PDF** for clean paper/PDF output, or open **Share Call Sheet** (`ShareDialog`) to copy or share the `#/share/...` URL.

---

## 7. Technology Stack

| Layer | Technology | Version / Notes |
| --- | --- | --- |
| UI Framework | React & React DOM | `^19.3.1` (JavaScript ES6+, JSX) |
| Build Tool & Dev Server | Vite (`@vitejs/plugin-react`) | `^8.4.3` / `^6.3.1` |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) | `^4.3.5` + custom Neo-Brutalist tokens in `src/index.css` |
| Icons | `lucide-react` | `^1.91.0` |
| PDF Generation | `jspdf` & `jspdf-autotable` | `^4.2.1` / `^5.0.9` (client-side A4 vector call sheet PDF) |
| Fonts | Google Fonts | `Space Grotesk` (500, 700) & `DM Sans` (400, 500, 700) |
| Unit Testing | Vitest, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom` | `^5.1.2` / `^31.3.0` / `^16.3.3` / `^8.0.0` |
| Persistence & Routing | Browser `localStorage` & Hash Routing | Client-side only (`#/share/...`) |
| Optional AI Extraction API | Vercel Serverless Function (`api/extract-schedule.js`) & Vite Dev Middleware | Groq Chat Completions (`qwen/qwen3.8-27b` primary vision + `openai/gpt-oss-120b` primary text with multi-model & dynamic `/v1/models` fallback; server-side `GROQ_API_KEY` only) |

---

## 8. Project Structure

```text
d:\film assn\
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
├── README.md
├── vercel.json
├── vite.config.js
├── api/
│   └── extract-schedule.js             # Server-side Groq AI vision & text extraction endpoint with multi-model & /v1/models fallback
├── docs/
│   └── screenshots/                    # Verified desktop & mobile PNG screenshots
└── src/
    ├── App.jsx                         # Top-level hash router (#/share/... vs Dashboard) + skip link
    ├── index.css                       # Tailwind v4 @import, theme tokens, Neo-Brutalist UI & @media print CSS
    ├── main.jsx                        # React entry point mounting <App />
    ├── components/
    │   ├── CallSheetPreview.jsx        # Printable & public read-only call sheet (Sections A–E)
    │   ├── CastForm.jsx                # Add/Edit cast member form with scene multi-select
    │   ├── CastManager.jsx             # Chronological cast schedule table & mobile cards
    │   ├── ConfirmDialog.jsx           # Native <dialog> confirmation modal
    │   ├── Header.jsx                  # Sticky .neo-header, status pill, Editor/Preview tabs, CTAs
    │   ├── SceneForm.jsx               # Add/Edit scene form with main/off-site location toggle
    │   ├── SceneImportDialog.jsx       # Native <dialog> Photo/Paper AI (qwen/qwen3.8-27b + fallbacks), Smart AI Text (openai/gpt-oss-120b + fallbacks) & offline rule-based importer with unified review screen
    │   ├── SceneManager.jsx            # Chronological scene schedule table & mobile cards
    │   ├── ShareDialog.jsx             # Native <dialog> static share URL builder, copy/share, warnings
    │   ├── ShootDetailsForm.jsx        # Production Details form + collapsible Logistics, Safety & Issuer Info
    │   └── WorkspaceDrawer.jsx         # Slide-out Workspace Drawer (Upcoming/Previous history, Studio Prefs, JSON Backup)
    ├── pages/
    │   ├── Dashboard.jsx               # Editor workspace state, persistence, validation, Load Demo Shoot & preview orchestration
    │   └── SharedCallSheet.jsx         # Isolated read-only public viewer (zero localStorage access)
    └── utils/
        ├── callSheetGenerator.js       # Canonical signature, staleness check, snapshot builder
        ├── pdfExport.js                # Client-side A4 vector PDF export via jsPDF + jspdf-autotable
        ├── sceneImportParser.js        # Deterministic parsePlainTextScenes & normalizeAiScheduleExtraction helpers
        ├── shareUtils.js               # UTF-8 Base64URL encode/decode, buildShareUrl, strict token validation
        ├── storage.js                  # Safe localStorage load/save/normalize/clear utilities
        ├── timeUtils.js                # Timezone-safe YYYY-MM-DD formatting, 12h/24h formatTimeDisplay, getTodayLocalIsoDate, sorters
        ├── validation.js               # Shoot, scene, cast, and generation gate validators
        └── __tests__/
            └── setsync.test.js         # Vitest unit test suite (35 tests)
```

---

## 9. Installation Instructions

**Prerequisites**: Node.js (v22+ / v24+ recommended) and `npm`.

```bash
# 1. Clone the repository
git clone https://github.com/Chinmaygouda/Syn_Studio.git
cd Syn_Studio

# 2. Install dependencies
npm install

# 3. (Optional) Enable AI Paper/Photo & Smart Text Extraction locally
# Create .env.local from .env.example and set GROQ_API_KEY (NEVER prefix with VITE_!)
cp .env.example .env.local
```

> **Security note**: Keep the environment variable named `GROQ_API_KEY` in `.env.local` (never `VITE_GROQ_API_KEY`). Vite dev middleware (`vite.config.js`) and the Vercel serverless function (`api/extract-schedule.js`) read `GROQ_API_KEY` strictly on the server so it is never exposed in the browser JavaScript bundle. Core editing, offline rule-based text import, printing, and sharing work without any API key.
```

---

## 10. Local Development Instructions

Start the Vite development server with hot module replacement:

```bash
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

Run the unit test suite (`vitest run` with `jsdom` environment):

```bash
npm test
```

---

## 11. Production Build Instructions

Create an optimized static bundle in `dist/`:

```bash
npm run build
```

Preview the production build locally before deploying:

```bash
npm run preview
```

---

## 12. Data Persistence Explanation

All editor persistence is handled safely inside `src/utils/storage.js`:

- **Storage Keys**:
  - `setsync_draft_v1` (`DRAFT_STORAGE_KEY`): Stores the current working draft (`{ schemaVersion: 1, shoot, scenes, cast }`, including optional `issuerName`, `issuerRole`, `shootDay`, `parkingInfo`, `hospitalInfo`, `productionNotes`) automatically on every edit via `saveDraft()`.
  - `setsync_snapshot_v1` (`SNAPSHOT_STORAGE_KEY`): Stores the most recently generated call sheet snapshot via `saveSnapshot()`.
  - `setsync_prefs_v1` (`PREFS_STORAGE_KEY`): Stores Studio Preferences (`{ issuerName, issuerRole, timeFormat }`) via `loadPreferences()` / `savePreferences()`.
  - `setsync_history_v1` (`HISTORY_STORAGE_KEY`): Stores up to `MAX_HISTORY_ENTRIES = 20` saved shoot entries (`{ id, updatedAt, draft, snapshot }`) via `loadShootHistory()`, `upsertShootHistoryEntry()`, `duplicateShootHistoryEntry()`, and `deleteShootHistoryEntry()`.
- **Portable JSON Backup (`exportDraftJson` / `importDraftFromJson`)**: Exports the active draft as formatted `schemaVersion: 1` JSON and validates imported `.json` backup files strictly through `normalizeDraft()` before loading into the editor.
- **Normalization & Dangling-ID Cleanup (`normalizeDraft` / `normalizeSnapshot`)**: Sanitizes partial or unknown JSON structures into a valid `schemaVersion: 1` draft or snapshot, guarantees unique scene and cast IDs (`generateStableId` using `crypto.randomUUID()` with fallback), normalizes boolean `useMainLocation`, and prunes any cast `sceneIds` referencing removed scenes.
- **Error Recovery (`loadDraft` / `loadSnapshot`)**: All `localStorage` reads and writes are wrapped in `try/catch`. If `localStorage` is disabled/unavailable (`storageAvailable: false`) or contains corrupted JSON or an unsupported `schemaVersion` (`recoveredFromError: true`), SetSync recovers cleanly with an empty draft and displays a non-blocking banner in `Dashboard`.
- **Full Reset**: Clicking **New Shoot / Clear** confirms via `ConfirmDialog` and calls `clearAllLocalData()`, removing active draft/snapshot keys (`setsync_draft_v1`, `setsync_snapshot_v1`) from `localStorage` while preserving saved history (`setsync_history_v1`) and Studio Preferences (`setsync_prefs_v1`).

---

## 13. Call Sheet Generation Explanation

Call sheet generation is orchestrated by `src/utils/validation.js` and `src/utils/callSheetGenerator.js`:

1. **Generation Gate (`validateForGeneration`)**: Verifies that all required shoot details are valid, at least one scene exists (`scenes.length >= 1`), scene numbers are unique, off-site scenes specify both location and address, and no scene or cast form is left open mid-edit (`editingScene` / `editingCast`). Cast members are optional (`0` cast renders a clean empty-cast notice).
2. **Snapshot Resolution (`buildCallSheetSnapshot`)**:
   - Resolves each scene's `resolvedLocation` and `resolvedAddress` from `draft.shoot` when `useMainLocation` is `true`, or from the scene's own `location` and `address` when `false`, and enriches each scene with chronologically ordered `requiredCast` (`[{ id, actorName, characterName, callTime }]`).
   - Sorts `scenes` chronologically by `scheduledTime` and `cast` independently by `callTime` (preserving insertion order on ties).
   - Resolves each cast member's `assignedScenes` ordered along the sorted shooting schedule while dropping dangling scene IDs.
   - Deduplicates distinct off-site `location + address` pairs into `locations.additional` alongside the associated `sceneNumbers`.
   - Stamps `schemaVersion: 1`, `generatedAt` (ISO timestamp), and `sourceSignature` (including optional logistics/issuer fields).
3. **Staleness Detection (`computeDraftSignature` & `isSnapshotOutdated`)**: Produces a canonical JSON signature trimming string whitespace and sorting cast `sceneIds` so whitespace-only non-changes do not cause false staleness, while any real change triggers **Changes pending regeneration** and the Preview warning banner.

---

## 14. Public Sharing Implementation

Public link creation and decoding live in `src/utils/shareUtils.js`, `src/components/ShareDialog.jsx`, and `src/pages/SharedCallSheet.jsx`:

- **Encoding (`buildShareUrl`)**: Strips the internal editor `sourceSignature`, serializes `{ schemaVersion, generatedAt, shoot, scenes, cast, locations }` to JSON, encodes the UTF-8 bytes in chunk-safe slices via `TextEncoder` + unpadded Base64URL (`encodeUtf8Base64Url` using `-` and `_` without `=`), and appends it to `#/share/<token>`.
- **URL Length Limits**:
  - `URL_SOFT_WARN_LENGTH = 4000`: Succeeds with a warning that long URLs may be truncated by some messaging apps.
  - `URL_HARD_MAX_LENGTH = 16000`: Refuses URL generation (`ok: false`) and recommends trimming descriptions or using **Print / Save as PDF**.
- **Read-Only Isolation**: `App.jsx` routes `#/share/...` hashes (including empty `#/share/`) to `SharedCallSheet`. `SharedCallSheet` validates tokens strictly via `parseAndValidateShareToken` (rejecting invalid Base64URL, invalid UTF-8, unsupported `schemaVersion !== 1`, invalid shoot/scene/cast structures, and stripping unsafe control characters), passes `isPublic={true}` to `CallSheetPreview` (hiding all editor/add/delete/regenerate controls), and **never reads or writes `localStorage`**.

---

## 15. Printing Functionality

SetSync supports both **direct 1-click PDF download** and **browser print**:

- **Direct 1-Click PDF Download (`src/utils/pdfExport.js`)**: Generates a structured A4 portrait vector PDF via `jsPDF` and `jspdf-autotable` (`buildCallSheetPdfFilename`, `generateCallSheetPdf`, `downloadCallSheetPdf`), preserving Sections A–E, `Required Cast`, `12h / 24h` time formatting, logistics/safety callouts, automatic page breaks, and `SetSync Call Sheet · Page X of Y` footers from both Editor Preview and Read-Only `#/share/...` links.
- **Browser Print (`@media print` in `src/index.css`)**:
  - Configures `@page { margin: 12mm; }`.
  - Forces white page backgrounds (`#ffffff`) and high-contrast `#000000` text while removing screen box shadows from `.call-sheet-paper`.
  - Hides editor chrome, action toolbars, navigation pills, and mobile card layouts via `.no-print` / `.print-hidden` (`display: none !important`) in `src/index.css` alongside Tailwind's `print:hidden` utility in `CallSheetPreview.jsx`.
  - Forces desktop schedule tables visible during print via `.print-table` (`display: table !important`) in `src/index.css` and Tailwind's `print:table` utility in `CallSheetPreview.jsx`.
  - Prevents awkward mid-row or heading page breaks using `break-inside: avoid` / `page-break-inside: avoid` on `tr` and `.print-keep`, and `break-after: avoid` / `page-break-after: avoid` on headings (`h1`–`h4`).

---

## 16. Screenshots

### Editor Workspace (Desktop)
![SetSync Editor Workspace](docs/screenshots/desktop_editor.png)

### Generated Call Sheet (Desktop)
![SetSync Generated Call Sheet](docs/screenshots/desktop_call_sheet.png)

### In-a-Hurry Urgent Call Briefing (Public Desktop View)
![SetSync Urgent Call Briefing Desktop](docs/screenshots/desktop_urgent_briefing.png)

### Mobile Urgent Briefing & Stacked Cards (`375px`)
![SetSync Mobile Urgent Briefing](docs/screenshots/mobile_urgent_briefing.png)

---

## 17. Deployment Instructions

### Vercel

**Live Deployment:** [https://setsyn.vercel.app/](https://setsyn.vercel.app/)

The repository includes `vercel.json` preconfigured for Vite (`"framework": "vite"`, `"buildCommand": "npm run build"`, `"outputDirectory": "dist"`, static SPA rewrites excluding `/assets/*` and `/api/*`, immutable cache headers on `/assets/*`, and HTTP security headers on `/(.*)` including `Content-Security-Policy` with `connect-src 'self'` and `img-src 'self' data: blob:`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`), while `index.html` also includes `<meta name="referrer" content="no-referrer" />` for static hosts such as GitHub Pages.

For optional AI photo/paper-sheet extraction on Vercel, add `GROQ_API_KEY` in **Project Settings → Environment Variables** (never use a `VITE_` prefix):

```bash
# Deploy using Vercel CLI
npm install -g vercel
vercel --prod
```

Or connect the Git repository directly in the Vercel dashboard — it detects `vercel.json` and deploys `dist/` automatically.

### GitHub Pages

1. If hosting under a repository subpath (`https://<username>.github.io/Syn_Studio/`), build with the matching base path (or set `base: '/Syn_Studio/'` in `vite.config.js`):
   ```bash
   npx vite build --base=/Syn_Studio/
   ```
2. Publish the contents of `dist/` to your `gh-pages` branch or via GitHub Actions (`actions/deploy-pages`). Because SetSync uses hash-based share routes (`#/share/...`), deep links resolve cleanly on GitHub Pages without server-side rewrite rules.

---

## 18. Known Limitations

- **Static URL snapshots**: Shared `#/share/...` links embed a point-in-time snapshot; editing the shoot afterward does not update previously sent links—you must regenerate and share a new URL.
- **No server sync, auth, or revocation**: There is no cloud backend, multi-user real-time collaboration, or link revocation. Anyone holding a share link can view its embedded schedule, so confidential addresses, phone numbers, or sensitive notes should not be shared publicly.
- **URL length limits**: Very large productions can exceed messaging app URL limits (`> 4,000` characters triggers a warning) or the `16,000`-character hard cap; use **Print / Save as PDF** in those cases.
- **Browser-local persistence & history (no cloud sync)**: Drafts, snapshots, Studio Preferences (`setsync_prefs_v1`), and saved shoot history (`setsync_history_v1`, capped at `20` entries) live strictly in the current browser's `localStorage` and do not sync across browsers or devices automatically. Clearing site data removes stored shoots; use **Export .json** / **Import .json** in the **Workspace** drawer to transfer or back up drafts manually.
- **Deterministic vs. AI Schedule Extraction**: The offline **Parse Lines** importer uses deterministic rule-based pattern matching (no API key required). Optional **Photo / Paper Sheet (AI)** and **Smart AI Parse** features require a server-side `GROQ_API_KEY` and internet access from the serverless `/api/extract-schedule` endpoint; extracted items must always be reviewed in the Review screen before applying.

---

## 19. Future Improvements

- Add crew/department call times (camera, sound, lighting, grip, HMUA) and equipment/prop checklists.
- Add live weather & sunrise/sunset callouts.
- Add optional LZ compression for shorter `#/share/...` URLs on multi-scene productions.
- Add multi-day shoot packet management and CSV/PDF direct export helpers.

---

## 20. AI Tools Used

- `[Placeholder — update with the exact AI coding/design assistants, models, and workflows used during your project development and review.]` *(Note: editable section — replace this placeholder with the specific tools you used before final submission.)*

---

## 21. Security Model & Cross-Verification Summary

SetSync is designed as a client-side, zero-backend application with strict input validation, snapshot isolation, and defense-in-depth browser controls:

- **Zero Dangerous Sinks & Same-Origin Network Boundary**: The codebase contains zero uses of `eval`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or `javascript:` URIs. The frontend makes no third-party API calls directly (`connect-src 'self'` in `vercel.json`); optional AI extraction calls only same-origin `/api/extract-schedule`.
- **Server-Side API Key Isolation (`api/extract-schedule.js`, `vite.config.js`, `.env.example`)**: `GROQ_API_KEY` is read strictly on the server (`env.GROQ_API_KEY || process.env.GROQ_API_KEY`) and is never prefixed with `VITE_`, ensuring it never enters client bundles. `/api/extract-schedule` enforces `POST`-only requests, `4.5MB` / `20,000`-character payload caps, strict `data:image/(jpeg|jpg|png|webp);base64,` MIME checks, and sanitized error responses without leaking credentials.
- **Untrusted `#/share/<token>` Token Validation (`src/utils/shareUtils.js`)**:
  - Enforces `URL_HARD_MAX_LENGTH` (`16000` characters) on both outgoing (`buildShareUrl`) and incoming (`parseAndValidateShareToken`) tokens before Base64URL/JSON decoding, with a soft warning above `URL_SOFT_WARN_LENGTH` (`4000`).
  - Validates strict unpadded Base64URL syntax (`BASE64URL_RE`: `/^[A-Za-z0-9_-]+$/`) and decodes UTF-8 fatally (`new TextDecoder('utf-8', { fatal: true })`), rejecting malformed, truncated, or corrupted payloads.
  - Enforces `schemaVersion === 1`, strips unsafe control characters (`sanitizeText`) across both required shoot fields and optional `issuerName`, `issuerRole`, `shootDay`, `parkingInfo`, `hospitalInfo`, `productionNotes`, and `requiredCast` fields, and reconstructs allowlisted plain objects (without spreading untrusted parsed keys) to prevent `__proto__`, `constructor`, and `prototype` pollution.
  - Displays a clear notice on `Issued by` attribution noting that issuer details are self-reported by the link creator.
  - Deduplicates repeated `scene.id` and `member.id` values to prevent duplicate React key collisions, and derives `locations.additional` strictly from validated `scenes` so crafted payloads cannot inject divergent location entries.
- **Storage Isolation & Resilience (`src/pages/SharedCallSheet.jsx`, `src/utils/storage.js`)**:
  - `SharedCallSheet` never reads or writes `localStorage` and forces `isPublic={true}` and `isOutdated={false}` on `CallSheetPreview`, hiding all add, edit, delete, share, and regenerate controls.
  - All `localStorage` access in `src/utils/storage.js` is wrapped in `try/catch` guards; `normalizeDraft` and `loadSnapshot` (`normalizeSnapshot`) deeply sanitize types, deduplicate IDs, prune dangling `sceneIds`, and fall back cleanly if browser storage is disabled or corrupted.
- **Safe `tel:` URI Normalization & Field Guards (`src/components/CallSheetPreview.jsx`)**:
  - Guards optional `shoot.contactName`, `shoot.contactPhone`, `shootDate`, and `generalCallTime` with explicit `typeof === 'string'` checks before calling string methods.
  - Sanitizes contact phone numbers with `.replace(/(?!^\+)[^\d]/g, '')` and renders an interactive `<a href="tel:...">` link only when dialable digits (`/\d/`) exist, preventing arbitrary scheme injection.
- **HTTP & Browser Security Headers (`vercel.json`, `index.html`)**:
  - `vercel.json` sets `Content-Security-Policy` (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
  - `index.html` adds `<meta name="referrer" content="no-referrer" />` across static hosts.
  - **Honest Threat Boundaries**: Share URLs encode unencrypted static snapshots inside the URL fragment (`#`); anyone holding the share URL can read the embedded shoot details, scenes, and cast schedule, and shared links cannot be revoked once distributed.
