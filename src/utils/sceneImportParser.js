import { parseIsoDate, parseTimeStringTo24h } from './timeUtils.js';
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

function cleanStr(value) {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value).trim();
  return '';
}

/**
 * Normalizes AI-extracted schedule JSON into validated shoot details, scenes
 * (with duplicate detection against existingScenes & batch and off-site flags),
 * and cast entries ready for coordinator review before merging into the draft.
 */
export function normalizeAiScheduleExtraction(extracted, existingScenes = []) {
  const safe =
    extracted && typeof extracted === 'object' && !Array.isArray(extracted)
      ? extracted
      : {};
  const rawShoot =
    safe.shoot && typeof safe.shoot === 'object' && !Array.isArray(safe.shoot)
      ? safe.shoot
      : {};

  const rawDate = cleanStr(rawShoot.shootDate);
  const shootDate = parseIsoDate(rawDate) ? rawDate : '';
  const generalCallTime = parseTimeStringTo24h(cleanStr(rawShoot.generalCallTime)) || '';

  const shoot = {
    productionName: cleanStr(rawShoot.productionName),
    shootDate,
    generalCallTime,
    mainLocation: cleanStr(rawShoot.mainLocation),
    mainAddress: cleanStr(rawShoot.mainAddress),
    contactName: cleanStr(rawShoot.contactName),
    contactPhone: cleanStr(rawShoot.contactPhone),
  };

  const hasShootData = Object.values(shoot).some(Boolean);

  const existingSet = new Set();
  if (Array.isArray(existingScenes)) {
    for (const scene of existingScenes) {
      const norm = normalizeSceneNumber(scene?.sceneNumber);
      if (norm) existingSet.add(norm);
    }
  }

  const batchSet = new Set();
  const rawScenes = Array.isArray(safe.scenes) ? safe.scenes : [];
  const scenes = [];
  let validSceneCount = 0;
  let invalidSceneCount = 0;

  rawScenes.forEach((item, idx) => {
    const lineNumber = idx + 1;
    const obj = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
    const sceneNumber = cleanStr(obj.sceneNumber);
    const description = cleanStr(obj.description);
    const scheduledTime = parseTimeStringTo24h(cleanStr(obj.scheduledTime)) || '';
    const location = cleanStr(obj.location);
    const address = cleanStr(obj.address);
    const useMainLocation = !(location || address);

    if (!sceneNumber || !description || !scheduledTime) {
      invalidSceneCount += 1;
      const missingParts = [];
      if (!sceneNumber) missingParts.push('scene number');
      if (!description) missingParts.push('description');
      if (!scheduledTime) missingParts.push('valid shooting time');
      scenes.push({
        lineNumber,
        valid: false,
        isDuplicate: false,
        status: 'invalid',
        error: `Missing or invalid ${missingParts.join(', ')}.`,
        warning: null,
        sceneNumber,
        description,
        scheduledTime,
        useMainLocation,
        location,
        address,
      });
      return;
    }

    const normScene = normalizeSceneNumber(sceneNumber);
    if (existingSet.has(normScene)) {
      invalidSceneCount += 1;
      scenes.push({
        lineNumber,
        valid: false,
        isDuplicate: true,
        status: 'duplicate',
        error: `Scene "${sceneNumber}" already exists in the schedule.`,
        warning: null,
        sceneNumber,
        description,
        scheduledTime,
        useMainLocation,
        location,
        address,
      });
      return;
    }

    if (batchSet.has(normScene)) {
      invalidSceneCount += 1;
      scenes.push({
        lineNumber,
        valid: false,
        isDuplicate: true,
        status: 'duplicate',
        error: `Duplicate scene "${sceneNumber}" in extracted batch.`,
        warning: null,
        sceneNumber,
        description,
        scheduledTime,
        useMainLocation,
        location,
        address,
      });
      return;
    }

    batchSet.add(normScene);
    validSceneCount += 1;
    const warning =
      !useMainLocation && (!location || !address)
        ? 'Off-site scene is missing either location or address — review after import.'
        : null;

    scenes.push({
      lineNumber,
      valid: true,
      isDuplicate: false,
      status: 'valid',
      error: null,
      warning,
      sceneNumber,
      description,
      scheduledTime,
      useMainLocation,
      location,
      address,
    });
  });

  const rawCast = Array.isArray(safe.cast) ? safe.cast : [];
  const cast = [];
  let validCastCount = 0;
  let invalidCastCount = 0;

  rawCast.forEach((item, idx) => {
    const obj = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
    const actorName = cleanStr(obj.actorName);
    const characterName = cleanStr(obj.characterName);
    const callTime = parseTimeStringTo24h(cleanStr(obj.callTime)) || '';

    const seenNums = new Set();
    const sceneNumbers = [];
    if (Array.isArray(obj.sceneNumbers)) {
      for (const num of obj.sceneNumbers) {
        const cleaned = cleanStr(num);
        const norm = normalizeSceneNumber(cleaned);
        if (cleaned && norm && !seenNums.has(norm)) {
          seenNums.add(norm);
          sceneNumbers.push(cleaned);
        }
      }
    }

    const valid = Boolean(actorName && characterName && callTime);
    if (valid) {
      validCastCount += 1;
    } else {
      invalidCastCount += 1;
    }

    const missingParts = [];
    if (!actorName) missingParts.push('actor name');
    if (!characterName) missingParts.push('character name');
    if (!callTime) missingParts.push('valid call time');

    cast.push({
      index: idx + 1,
      valid,
      status: valid ? 'valid' : 'invalid',
      error: valid ? null : `Missing or invalid ${missingParts.join(', ')}.`,
      actorName,
      characterName,
      callTime,
      sceneNumbers,
    });
  });

  return {
    shoot,
    hasShootData,
    scenes,
    cast,
    validSceneCount,
    invalidSceneCount,
    validCastCount,
    invalidCastCount,
  };
}
