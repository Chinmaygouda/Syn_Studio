import { parseTimeStringTo24h } from './timeUtils.js';
import { normalizeSceneNumber } from './validation.js';

const PIPE_SCENE_PREFIX_RE = /^(?:scene|sc\.?)\s+/i;
const PAREN_TRAILING_TIME_RE = /\(([^()]+)\)\s*$/;
const SEP_TRAILING_TIME_RE =
  /(?:\s*(?:-|–|—|\||@|,)\s*)(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}|\d{4})\s*$/i;
const LABELED_SCENE_DESC_RE =
  /^(?:scene|sc\.?)\s+([^:\-–—|]+?)\s*(?:-|–|—|:|\||\.|,)\s*(.+)$/i;
const NUMERIC_SCENE_DESC_RE =
  /^(\d+[a-z0-9\-_/]*(?:\.[a-z0-9]+)*)\s*(?:-|–|—|:|\||\.|,)\s*(.+)$/i;

function parseSingleLine(trimmedLine) {
  // Strategy 1: Pipe-delimited "<scene> | <description> | <time>"
  if (trimmedLine.includes('|')) {
    const parts = trimmedLine.split('|').map((part) => part.trim());
    if (parts.length === 3) {
      const sceneNumber = parts[0].replace(PIPE_SCENE_PREFIX_RE, '').trim();
      const description = parts[1];
      const scheduledTime = parseTimeStringTo24h(parts[2]);

      if (sceneNumber && description && scheduledTime) {
        return { ok: true, sceneNumber, description, scheduledTime };
      }
      return {
        ok: false,
        error:
          'Pipe-separated line must contain Scene #, Description, and a valid time (e.g. "01 | Hero enters | 08:30 AM").',
      };
    }
  }

  // Strategy 2: Extract trailing time from parentheses or after a delimiter
  let scheduledTime = null;
  let rest = '';

  const parenMatch = PAREN_TRAILING_TIME_RE.exec(trimmedLine);
  if (parenMatch) {
    const candidate = parseTimeStringTo24h(parenMatch[1]);
    if (candidate) {
      scheduledTime = candidate;
      rest = trimmedLine.slice(0, parenMatch.index).trim();
    }
  }

  if (!scheduledTime) {
    const sepMatch = SEP_TRAILING_TIME_RE.exec(trimmedLine);
    if (sepMatch) {
      const candidate = parseTimeStringTo24h(sepMatch[1]);
      if (candidate) {
        scheduledTime = candidate;
        rest = trimmedLine.slice(0, sepMatch.index).trim();
      }
    }
  }

  if (!scheduledTime || !rest) {
    return {
      ok: false,
      error:
        'Could not parse a valid scene number, description, and time (e.g. "Scene 01 - Hero enters - 08:00 AM" or "Scene 3: Chase (14:00)").',
    };
  }

  // Strip trailing separators left before a parenthesized time, if any
  rest = rest.replace(/[\-–—:|,]+$/, '').trim();

  const labeledMatch = LABELED_SCENE_DESC_RE.exec(rest);
  if (labeledMatch) {
    const sceneNumber = labeledMatch[1].trim();
    const description = labeledMatch[2].trim();
    if (sceneNumber && description) {
      return { ok: true, sceneNumber, description, scheduledTime };
    }
  }

  const numericMatch = NUMERIC_SCENE_DESC_RE.exec(rest);
  if (numericMatch) {
    const sceneNumber = numericMatch[1].trim();
    const description = numericMatch[2].trim();
    if (sceneNumber && description) {
      return { ok: true, sceneNumber, description, scheduledTime };
    }
  }

  return {
    ok: false,
    error:
      'Could not identify both Scene # and Description (e.g. "Scene 01 - Hero introduction - 08:00 AM").',
  };
}

/**
 * Deterministic rule-based plain-text scene importer (non-AI).
 * Parses lines such as:
 * - "Scene 01 - Hero introduction - 08:00 AM"
 * - "01 | Hero meets villain | 9:30 AM"
 * - "Scene 3: Chase sequence (14:00)"
 * Flags invalid lines and duplicates against existingScenes or earlier batch lines.
 * Returns { items, validCount, invalidCount }.
 */
export function parsePlainTextScenes(rawText, existingScenes = []) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { items: [], validCount: 0, invalidCount: 0 };
  }

  const existingSet = new Set();
  if (Array.isArray(existingScenes)) {
    for (const scene of existingScenes) {
      const norm = normalizeSceneNumber(scene?.sceneNumber);
      if (norm) existingSet.add(norm);
    }
  }

  const batchSet = new Set();
  const lines = rawText.split(/\r?\n/);
  const items = [];
  let validCount = 0;
  let invalidCount = 0;

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    const lineNumber = idx + 1;
    const parsed = parseSingleLine(trimmed);

    if (!parsed.ok) {
      invalidCount += 1;
      items.push({
        lineNumber,
        rawLine: trimmed,
        valid: false,
        isDuplicate: false,
        status: 'invalid',
        error: parsed.error,
        sceneNumber: '',
        description: '',
        scheduledTime: '',
      });
      return;
    }

    const normScene = normalizeSceneNumber(parsed.sceneNumber);
    if (existingSet.has(normScene)) {
      invalidCount += 1;
      items.push({
        lineNumber,
        rawLine: trimmed,
        valid: false,
        isDuplicate: true,
        status: 'duplicate',
        error: `Scene "${parsed.sceneNumber}" already exists in the schedule.`,
        sceneNumber: parsed.sceneNumber,
        description: parsed.description,
        scheduledTime: parsed.scheduledTime,
      });
      return;
    }

    if (batchSet.has(normScene)) {
      invalidCount += 1;
      items.push({
        lineNumber,
        rawLine: trimmed,
        valid: false,
        isDuplicate: true,
        status: 'duplicate',
        error: `Duplicate scene "${parsed.sceneNumber}" found earlier in pasted text.`,
        sceneNumber: parsed.sceneNumber,
        description: parsed.description,
        scheduledTime: parsed.scheduledTime,
      });
      return;
    }

    batchSet.add(normScene);
    validCount += 1;
    items.push({
      lineNumber,
      rawLine: trimmed,
      valid: true,
      isDuplicate: false,
      status: 'valid',
      error: null,
      sceneNumber: parsed.sceneNumber,
      description: parsed.description,
      scheduledTime: parsed.scheduledTime,
    });
  });

  return { items, validCount, invalidCount };
}
