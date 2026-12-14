import { isValid24hTime, isValidIsoDate } from './timeUtils.js';

const PHONE_ALLOWED_CHARS_RE = /^[+\d\s()-]+$/;

function trimmedString(value) {
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim();
}

/**
 * Normalizes a scene number for case- and whitespace-insensitive uniqueness checks.
 */
export function normalizeSceneNumber(val) {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Validates main production shoot details.
 * Returns { isValid, errors }.
 */
export function validateShootDetails(shoot) {
  const data = shoot && typeof shoot === 'object' ? shoot : {};
  const errors = {};

  if (!trimmedString(data.productionName)) {
    errors.productionName = 'Production or project name is required.';
  }

  const shootDate = trimmedString(data.shootDate);
  if (!shootDate) {
    errors.shootDate = 'Shoot date is required.';
  } else if (!isValidIsoDate(shootDate)) {
    errors.shootDate = 'Enter a valid shoot date (YYYY-MM-DD).';
  }

  const generalCallTime = trimmedString(data.generalCallTime);
  if (!generalCallTime) {
    errors.generalCallTime = 'General call time is required.';
  } else if (!isValid24hTime(generalCallTime)) {
    errors.generalCallTime = 'Enter a valid general call time (HH:mm).';
  }

  if (!trimmedString(data.mainLocation)) {
    errors.mainLocation = 'Main shooting location is required.';
  }

  if (!trimmedString(data.mainAddress)) {
    errors.mainAddress = 'Complete main shooting address is required.';
  }

  const contactPhone = trimmedString(data.contactPhone);
  if (contactPhone) {
    const digitsCount = (contactPhone.match(/\d/g) || []).length;
    if (!PHONE_ALLOWED_CHARS_RE.test(contactPhone) || digitsCount < 6) {
      errors.contactPhone =
        'Contact phone must use valid phone characters and at least 6 digits.';
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validates a single scene entry against required fields, off-site location rules,
 * and scene number uniqueness (ignoring editingId when editing an existing scene).
 * Returns { isValid, errors }.
 */
export function validateSceneInput(scene, existingScenes = [], editingId = null) {
  const data = scene && typeof scene === 'object' ? scene : {};
  const errors = {};

  const sceneNumber = trimmedString(data.sceneNumber);
  if (!sceneNumber) {
    errors.sceneNumber = 'Scene number is required.';
  } else {
    const normalized = normalizeSceneNumber(sceneNumber);
    const list = Array.isArray(existingScenes) ? existingScenes : [];
    const hasDuplicate = list.some(
      (item) =>
        item &&
        item.id !== editingId &&
        normalizeSceneNumber(item.sceneNumber) === normalized
    );
    if (hasDuplicate) {
      errors.sceneNumber = `Scene "${sceneNumber}" already exists in the schedule.`;
    }
  }

  if (!trimmedString(data.description)) {
    errors.description = 'Scene description is required.';
  }

  const scheduledTime = trimmedString(data.scheduledTime);
  if (!scheduledTime) {
    errors.scheduledTime = 'Scheduled shooting time is required.';
  } else if (!isValid24hTime(scheduledTime)) {
    errors.scheduledTime = 'Enter a valid shooting time (HH:mm).';
  }

  if (!data.useMainLocation) {
    if (!trimmedString(data.location)) {
      errors.location = 'Scene location is required when not using main location.';
    }
    if (!trimmedString(data.address)) {
      errors.address = 'Scene address is required when not using main location.';
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validates a cast member entry. sceneIds assignment is optional.
 * Returns { isValid, errors }.
 */
export function validateCastInput(castMember) {
  const data = castMember && typeof castMember === 'object' ? castMember : {};
  const errors = {};

  if (!trimmedString(data.actorName)) {
    errors.actorName = 'Actor name is required.';
  }

  if (!trimmedString(data.characterName)) {
    errors.characterName = 'Character name is required.';
  }

  const callTime = trimmedString(data.callTime);
  if (!callTime) {
    errors.callTime = 'Individual call time is required.';
  } else if (!isValid24hTime(callTime)) {
    errors.callTime = 'Enter a valid call time (HH:mm).';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validates the entire draft and open UI edit state before generating a call sheet.
 * Allows 0 cast members, requires >= 1 scene, blocks open inline edits, checks duplicates
 * and off-site locations. Returns { isValid, shootErrors, scheduleErrors, summaryErrors }.
 */
export function validateForGeneration(
  draft,
  uiState = { editingScene: false, editingCast: false }
) {
  const safeDraft = draft && typeof draft === 'object' ? draft : {};
  const shootResult = validateShootDetails(safeDraft.shoot);
  const shootErrors = shootResult.errors;
  const scheduleErrors = {};
  const summaryErrors = [];

  for (const msg of Object.values(shootErrors)) {
    summaryErrors.push(msg);
  }

  if (uiState?.editingScene) {
    const msg =
      'Save or cancel the scene you are currently editing before generating the call sheet.';
    scheduleErrors.editingScene = msg;
    summaryErrors.push(msg);
  }

  if (uiState?.editingCast) {
    const msg =
      'Save or cancel the cast member you are currently editing before generating the call sheet.';
    scheduleErrors.editingCast = msg;
    summaryErrors.push(msg);
  }

  const scenes = Array.isArray(safeDraft.scenes) ? safeDraft.scenes : [];
  if (scenes.length === 0) {
    const msg = 'Add at least one scene to the schedule before generating.';
    scheduleErrors.scenes = msg;
    summaryErrors.push(msg);
  } else {
    const seenCounts = new Map();
    for (const scene of scenes) {
      const norm = normalizeSceneNumber(scene?.sceneNumber);
      if (norm) {
        seenCounts.set(norm, (seenCounts.get(norm) || 0) + 1);
      }
    }

    const duplicateLabels = [];
    for (const scene of scenes) {
      const norm = normalizeSceneNumber(scene?.sceneNumber);
      if (norm && seenCounts.get(norm) > 1) {
        const label = trimmedString(scene?.sceneNumber);
        if (!duplicateLabels.includes(label)) {
          duplicateLabels.push(label);
        }
      }
    }

    if (duplicateLabels.length > 0) {
      const msg = `Resolve duplicate scene numbers (${duplicateLabels.join(', ')}) before generating.`;
      scheduleErrors.duplicateScenes = msg;
      summaryErrors.push(msg);
    }

    let hasInvalidOffSite = false;
    let hasInvalidSceneFields = false;
    for (const scene of scenes) {
      const sceneCheck = validateSceneInput(scene, scenes, scene?.id);
      if (!sceneCheck.isValid) {
        if (sceneCheck.errors.location || sceneCheck.errors.address) {
          hasInvalidOffSite = true;
        }
        if (
          sceneCheck.errors.sceneNumber ||
          sceneCheck.errors.description ||
          sceneCheck.errors.scheduledTime
        ) {
          hasInvalidSceneFields = true;
        }
      }
    }

    if (hasInvalidSceneFields) {
      const msg =
        'One or more scenes have missing or invalid number, description, or shooting time.';
      scheduleErrors.invalidScenes = msg;
      summaryErrors.push(msg);
    }

    if (hasInvalidOffSite) {
      const msg =
        'All scenes not using the main location must include both a scene location and address.';
      scheduleErrors.offSiteLocations = msg;
      summaryErrors.push(msg);
    }
  }

  const cast = Array.isArray(safeDraft.cast) ? safeDraft.cast : [];
  const hasInvalidCast = cast.some((member) => !validateCastInput(member).isValid);
  if (hasInvalidCast) {
    const msg =
      'One or more cast entries have missing or invalid actor name, character, or call time.';
    scheduleErrors.invalidCast = msg;
    summaryErrors.push(msg);
  }

  return {
    isValid:
      Object.keys(shootErrors).length === 0 &&
      Object.keys(scheduleErrors).length === 0,
    shootErrors,
    scheduleErrors,
    summaryErrors,
  };
}

