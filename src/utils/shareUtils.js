import { isValid24hTime } from './timeUtils.js';
import { validateShootDetails } from './validation.js';

export const SHARE_HASH_PREFIX = '#/share/';
export const COMPACT_V2_PREFIX = 'c2.';
export const COMPRESSED_V2_PREFIX = 'z2.';
export const URL_SOFT_WARN_LENGTH = 4000;
export const URL_HARD_MAX_LENGTH = 16000;
export const MAX_DECOMPRESSED_BYTES = 262_144;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
// eslint-disable-next-line no-control-regex
const UNSAFE_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeText(value, allowNewlines = false) {
  if (typeof value !== 'string') {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value).trim();
    }
    return '';
  }
  let cleaned = value.replace(UNSAFE_CONTROL_CHARS_RE, '');
  if (!allowNewlines) {
    cleaned = cleaned.replace(/[\r\n\t]+/g, ' ');
  }
  return cleaned.trim();
}

/**
 * Encodes raw bytes into unpadded URL-safe Base64URL in chunk-safe slices.
 */
export function encodeBytesToBase64Url(bytes) {
  const safeBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < safeBytes.length; i += chunkSize) {
    const slice = safeBytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  const base64 = btoa(parts.join(''));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodes an unpadded Base64URL token into raw Uint8Array bytes.
 */
export function decodeBase64UrlToBytes(token) {
  if (typeof token !== 'string' || !token) {
    throw new Error('Share token must be a non-empty string.');
  }
  if (!BASE64URL_RE.test(token)) {
    throw new Error('Share token contains invalid Base64URL characters.');
  }

  let base64 = token.replace(/-/g, '+').replace(/_/g, '/');
  const mod = base64.length % 4;
  if (mod === 1) {
    throw new Error('Share token has an invalid Base64URL length.');
  }
  if (mod > 0) {
    base64 += '='.repeat(4 - mod);
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes a UTF-8 string into unpadded URL-safe Base64URL using TextEncoder
 * in chunk-safe slices for arbitrarily large call sheets.
 */
export function encodeUtf8Base64Url(str) {
  const bytes = new TextEncoder().encode(String(str ?? ''));
  return encodeBytesToBase64Url(bytes);
}

/**
 * Decodes an unpadded Base64URL token back into a strict UTF-8 string.
 * Throws on invalid Base64URL syntax or invalid/truncated UTF-8 sequences.
 */
export function decodeUtf8Base64Url(token) {
  const bytes = decodeBase64UrlToBytes(token);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

async function runByteStreamTransform(transformStream, inputBytes, maxOutputBytes = Infinity) {
  const writer = transformStream.writable.getWriter();
  const reader = transformStream.readable.getReader();

  const readPromise = (async () => {
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxOutputBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('Share payload exceeds maximum decoded byte limit.');
        }
        chunks.push(value);
      }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  })();

  const writePromise = (async () => {
    try {
      await writer.write(inputBytes);
      await writer.close();
    } catch {
      // Ignore write abort when reader stops early
    }
  })();

  const output = await readPromise;
  await writePromise;
  return output;
}

function trimTrailingEmptyStrings(arr) {
  const out = [...arr];
  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }
  return out;
}

function buildCompactV2Tuple(snapshot) {
  const shoot = isPlainObject(snapshot.shoot) ? snapshot.shoot : {};
  const shootTuple = trimTrailingEmptyStrings([
    sanitizeText(shoot.productionName),
    sanitizeText(shoot.shootDate),
    sanitizeText(shoot.generalCallTime),
    sanitizeText(shoot.mainLocation),
    sanitizeText(shoot.mainAddress, true),
    sanitizeText(shoot.contactName),
    sanitizeText(shoot.contactPhone),
    sanitizeText(shoot.issuerName),
    sanitizeText(shoot.issuerRole),
    sanitizeText(shoot.shootDay),
    sanitizeText(shoot.parkingInfo, true),
    sanitizeText(shoot.hospitalInfo, true),
    sanitizeText(shoot.productionNotes, true),
  ]);

  const rawScenes = Array.isArray(snapshot.scenes) ? snapshot.scenes : [];
  const sceneIndexById = new Map();
  const sceneIndexByNumber = new Map();
  const sceneTuples = [];

  for (let i = 0; i < rawScenes.length; i += 1) {
    const sc = rawScenes[i];
    if (!isPlainObject(sc)) continue;
    const idx = sceneTuples.length;
    const id = sanitizeText(sc.id);
    const num = sanitizeText(sc.sceneNumber);
    if (id && !sceneIndexById.has(id)) sceneIndexById.set(id, idx);
    if (num && !sceneIndexByNumber.has(num)) sceneIndexByNumber.set(num, idx);

    const useMain =
      typeof sc.useMainLocation === 'boolean' ? sc.useMainLocation : true;
    const base = [
      num,
      sanitizeText(sc.description, true),
      sanitizeText(sc.scheduledTime),
    ];

    if (!useMain) {
      const loc = sanitizeText(sc.location) || sanitizeText(sc.resolvedLocation);
      const addr = sanitizeText(sc.address, true) || sanitizeText(sc.resolvedAddress, true);
      base.push(loc, addr);
    }
    sceneTuples.push(base);
  }

  const rawCast = Array.isArray(snapshot.cast) ? snapshot.cast : [];
  const castTuples = [];
  for (const member of rawCast) {
    if (!isPlainObject(member)) continue;
    const indexSet = new Set();
    if (Array.isArray(member.sceneIds)) {
      for (const sid of member.sceneIds) {
        const idx = sceneIndexById.get(sanitizeText(sid));
        if (typeof idx === 'number') indexSet.add(idx);
      }
    }
    if (indexSet.size === 0 && Array.isArray(member.assignedScenes)) {
      for (const assigned of member.assignedScenes) {
        if (!isPlainObject(assigned)) continue;
        const byId = sceneIndexById.get(sanitizeText(assigned.id));
        const byNum = sceneIndexByNumber.get(sanitizeText(assigned.sceneNumber));
        const idx = typeof byId === 'number' ? byId : byNum;
        if (typeof idx === 'number') indexSet.add(idx);
      }
    }

    const indices = Array.from(indexSet).sort((a, b) => a - b);
    const tuple = [
      sanitizeText(member.actorName),
      sanitizeText(member.characterName),
      sanitizeText(member.callTime),
    ];
    if (indices.length > 0) {
      tuple.push(indices);
    }
    castTuples.push(tuple);
  }

  return [2, sanitizeText(snapshot.generatedAt), shootTuple, sceneTuples, castTuples];
}

function expandCompactV2Tuple(parsed) {
  if (!Array.isArray(parsed) || parsed.length < 4 || parsed[0] !== 2) {
    return null;
  }

  const generatedAt = typeof parsed[1] === 'string' ? parsed[1] : '';
  const rawShoot = parsed[2];
  const rawScenes = parsed[3];
  const rawCast = parsed.length >= 5 ? parsed[4] : [];

  if (!Array.isArray(rawShoot) || !Array.isArray(rawScenes) || !Array.isArray(rawCast)) {
    return null;
  }

  const shoot = {
    productionName: typeof rawShoot[0] === 'string' ? rawShoot[0] : '',
    shootDate: typeof rawShoot[1] === 'string' ? rawShoot[1] : '',
    generalCallTime: typeof rawShoot[2] === 'string' ? rawShoot[2] : '',
    mainLocation: typeof rawShoot[3] === 'string' ? rawShoot[3] : '',
    mainAddress: typeof rawShoot[4] === 'string' ? rawShoot[4] : '',
    contactName: typeof rawShoot[5] === 'string' ? rawShoot[5] : '',
    contactPhone: typeof rawShoot[6] === 'string' ? rawShoot[6] : '',
    issuerName: typeof rawShoot[7] === 'string' ? rawShoot[7] : '',
    issuerRole: typeof rawShoot[8] === 'string' ? rawShoot[8] : '',
    shootDay: typeof rawShoot[9] === 'string' ? rawShoot[9] : '',
    parkingInfo: typeof rawShoot[10] === 'string' ? rawShoot[10] : '',
    hospitalInfo: typeof rawShoot[11] === 'string' ? rawShoot[11] : '',
    productionNotes: typeof rawShoot[12] === 'string' ? rawShoot[12] : '',
  };

  const scenes = [];
  for (let i = 0; i < rawScenes.length; i += 1) {
    const item = rawScenes[i];
    if (!Array.isArray(item) || item.length < 3) return null;
    const isOffSite = item.length >= 5;
    scenes.push({
      id: `scene_${i + 1}`,
      sceneNumber: typeof item[0] === 'string' || typeof item[0] === 'number' ? String(item[0]) : '',
      description: typeof item[1] === 'string' ? item[1] : '',
      scheduledTime: typeof item[2] === 'string' ? item[2] : '',
      useMainLocation: !isOffSite,
      location: isOffSite && typeof item[3] === 'string' ? item[3] : '',
      address: isOffSite && typeof item[4] === 'string' ? item[4] : '',
    });
  }

  const cast = [];
  for (let i = 0; i < rawCast.length; i += 1) {
    const item = rawCast[i];
    if (!Array.isArray(item) || item.length < 3) return null;
    const rawIndices = item.length >= 4 ? item[3] : [];
    if (!Array.isArray(rawIndices)) return null;

    const sceneIds = [];
    const seen = new Set();
    for (const idx of rawIndices) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= scenes.length) {
        return null;
      }
      const sid = scenes[idx].id;
      if (!seen.has(sid)) {
        seen.add(sid);
        sceneIds.push(sid);
      }
    }

    cast.push({
      id: `cast_${i + 1}`,
      actorName: typeof item[0] === 'string' ? item[0] : '',
      characterName: typeof item[1] === 'string' ? item[1] : '',
      callTime: typeof item[2] === 'string' ? item[2] : '',
      sceneIds,
    });
  }

  return {
    schemaVersion: 1,
    generatedAt,
    shoot,
    scenes,
    cast,
  };
}

function resolveBaseOriginPath(baseHref) {
  const fallback =
    typeof window !== 'undefined' && window.location
      ? `${window.location.origin}${window.location.pathname}`
      : 'http://localhost/';
  const candidate = baseHref || fallback;

  try {
    const parsed = new URL(candidate);
    if (parsed.origin && parsed.origin !== 'null') {
      return `${parsed.origin}${parsed.pathname}`;
    }
  } catch {
    // Fallback below if candidate is not a standard absolute URL
  }

  return String(candidate).split('#')[0].split('?')[0];
}

function finalizeShareUrlResult(token, baseHref) {
  const base = resolveBaseOriginPath(baseHref);
  const url = `${base}${SHARE_HASH_PREFIX}${token}`;
  const urlLength = url.length;

  if (urlLength > URL_HARD_MAX_LENGTH) {
    return {
      ok: false,
      error: `Share link is ${urlLength} characters, exceeding the ${URL_HARD_MAX_LENGTH}-character limit. Trim descriptions or use Print / Save as PDF instead.`,
      urlLength,
    };
  }

  if (urlLength > URL_SOFT_WARN_LENGTH) {
    return {
      ok: true,
      url,
      warning: `This share link is ${urlLength} characters long (over ${URL_SOFT_WARN_LENGTH}). Some chat apps may truncate long URLs — test the pasted link or share a PDF.`,
      urlLength,
    };
  }

  return {
    ok: true,
    url,
    warning: null,
    urlLength,
  };
}

/**
 * Synchronously builds a compact v2 shareable URL (c2.<Base64URL>) without
 * repeated venue metadata, UUID bloat, or internal editor sourceSignature.
 */
export function buildShareUrl(snapshot, baseHref) {
  if (!isPlainObject(snapshot)) {
    return {
      ok: false,
      error: 'Generate a valid call sheet before building a share link.',
      urlLength: 0,
    };
  }

  const compactTuple = buildCompactV2Tuple(snapshot);
  const token = `${COMPACT_V2_PREFIX}${encodeUtf8Base64Url(JSON.stringify(compactTuple))}`;
  return finalizeShareUrlResult(token, baseHref);
}

/**
 * Builds the shortest zero-backend shareable URL using browser-native deflate-raw
 * compression (z2.<Base64URL>) over the compact v2 payload, automatically picking
 * uncompressed c2. if CompressionStream is unavailable or c2. is shorter.
 */
export async function buildShareUrlAsync(snapshot, baseHref) {
  if (!isPlainObject(snapshot)) {
    return {
      ok: false,
      error: 'Generate a valid call sheet before building a share link.',
      urlLength: 0,
    };
  }

  const compactJson = JSON.stringify(buildCompactV2Tuple(snapshot));
  const compactToken = `${COMPACT_V2_PREFIX}${encodeUtf8Base64Url(compactJson)}`;

  if (typeof CompressionStream === 'function') {
    try {
      const inputBytes = new TextEncoder().encode(compactJson);
      const compressedBytes = await runByteStreamTransform(
        new CompressionStream('deflate-raw'),
        inputBytes
      );
      const compressedToken = `${COMPRESSED_V2_PREFIX}${encodeBytesToBase64Url(compressedBytes)}`;
      if (compressedToken.length < compactToken.length) {
        return finalizeShareUrlResult(compressedToken, baseHref);
      }
    } catch {
      // Fallback safely to uncompressed compact v2 token
    }
  }

  return finalizeShareUrlResult(compactToken, baseHref);
}

/**
 * Extracts the share token from a hash string like "#/share/<token>".
 * Returns "" when "#/share/" is matched with an empty token (so the viewer can show
 * an explicit invalid-link state), or null when the hash is not a share route.
 */
export function extractShareTokenFromHash(hash) {
  if (typeof hash !== 'string') return null;
  const trimmed = hash.trim();
  if (!trimmed) return null;

  let path = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (path === 'share' || path.startsWith('share/')) {
    path = `/${path}`;
  }

  path = path.split('?')[0];

  if (path === '/share' || path === '/share/') {
    return '';
  }

  if (path.startsWith('/share/')) {
    return path.slice('/share/'.length).replace(/\/+$/, '');
  }

  return null;
}

function validateNormalizedDecodedPayload(parsed) {
  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: 'Invalid call sheet link payload format.',
    };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: 'This call sheet link uses an unsupported version.',
    };
  }

  if (!isPlainObject(parsed.shoot)) {
    return {
      ok: false,
      error: 'Shared call sheet is missing production details.',
    };
  }

  const shoot = {
    productionName: sanitizeText(parsed.shoot.productionName),
    shootDate: sanitizeText(parsed.shoot.shootDate),
    generalCallTime: sanitizeText(parsed.shoot.generalCallTime),
    mainLocation: sanitizeText(parsed.shoot.mainLocation),
    mainAddress: sanitizeText(parsed.shoot.mainAddress, true),
    contactName: sanitizeText(parsed.shoot.contactName),
    contactPhone: sanitizeText(parsed.shoot.contactPhone),
    issuerName: sanitizeText(parsed.shoot.issuerName),
    issuerRole: sanitizeText(parsed.shoot.issuerRole),
    shootDay: sanitizeText(parsed.shoot.shootDay),
    parkingInfo: sanitizeText(parsed.shoot.parkingInfo, true),
    hospitalInfo: sanitizeText(parsed.shoot.hospitalInfo, true),
    productionNotes: sanitizeText(parsed.shoot.productionNotes, true),
  };

  const shootValidation = validateShootDetails(shoot);
  if (!shootValidation.isValid) {
    return {
      ok: false,
      error: 'Shared call sheet has incomplete or invalid production details.',
    };
  }

  if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    return {
      ok: false,
      error: 'Shared call sheet must include at least one valid scene.',
    };
  }

  const scenes = [];
  const sceneById = new Map();
  const seenSceneIds = new Set();
  for (let i = 0; i < parsed.scenes.length; i += 1) {
    const item = parsed.scenes[i];
    if (!isPlainObject(item)) {
      return {
        ok: false,
        error: 'Shared call sheet contains malformed scene data.',
      };
    }

    const sceneNumber = sanitizeText(item.sceneNumber);
    const description = sanitizeText(item.description, true);
    const scheduledTime = sanitizeText(item.scheduledTime);
    const useMainLocation =
      typeof item.useMainLocation === 'boolean' ? item.useMainLocation : true;

    const rawLoc = sanitizeText(item.location);
    const rawAddr = sanitizeText(item.address, true);
    const resolvedLocation =
      sanitizeText(item.resolvedLocation) ||
      (useMainLocation ? shoot.mainLocation : rawLoc);
    const resolvedAddress =
      sanitizeText(item.resolvedAddress, true) ||
      (useMainLocation ? shoot.mainAddress : rawAddr);

    if (
      !sceneNumber ||
      !description ||
      !isValid24hTime(scheduledTime) ||
      !resolvedLocation ||
      !resolvedAddress
    ) {
      return {
        ok: false,
        error: 'Shared call sheet contains an incomplete or invalid scene.',
      };
    }

    let id = sanitizeText(item.id);
    if (!id || seenSceneIds.has(id)) {
      id = `scene_${i + 1}`;
      let suffix = 1;
      while (seenSceneIds.has(id)) {
        suffix += 1;
        id = `scene_${i + 1}_${suffix}`;
      }
    }
    seenSceneIds.add(id);

    const sanitizedScene = {
      id,
      sceneNumber,
      description,
      scheduledTime,
      useMainLocation,
      location: useMainLocation ? '' : rawLoc || resolvedLocation,
      address: useMainLocation ? '' : rawAddr || resolvedAddress,
      resolvedLocation,
      resolvedAddress,
    };
    if (Array.isArray(item.requiredCast)) {
      sanitizedScene.requiredCast = item.requiredCast
        .filter(isPlainObject)
        .map((rc, rcIdx) => ({
          id: sanitizeText(rc.id) || `rc_${i + 1}_${rcIdx + 1}`,
          actorName: sanitizeText(rc.actorName),
          characterName: sanitizeText(rc.characterName),
          callTime: sanitizeText(rc.callTime),
        }))
        .filter((rc) => rc.actorName);
    }
    scenes.push(sanitizedScene);
    sceneById.set(id, sanitizedScene);
  }

  if (!Array.isArray(parsed.cast)) {
    return {
      ok: false,
      error: 'Shared call sheet contains malformed cast data.',
    };
  }

  const cast = [];
  const seenCastIds = new Set();
  for (let i = 0; i < parsed.cast.length; i += 1) {
    const member = parsed.cast[i];
    if (!isPlainObject(member)) {
      return {
        ok: false,
        error: 'Shared call sheet contains a malformed cast entry.',
      };
    }

    const actorName = sanitizeText(member.actorName);
    const characterName = sanitizeText(member.characterName);
    const callTime = sanitizeText(member.callTime);

    if (!actorName || !characterName || !isValid24hTime(callTime)) {
      return {
        ok: false,
        error: 'Shared call sheet contains an incomplete or invalid cast entry.',
      };
    }

    let id = sanitizeText(member.id);
    if (!id || seenCastIds.has(id)) {
      id = `cast_${i + 1}`;
      let suffix = 1;
      while (seenCastIds.has(id)) {
        suffix += 1;
        id = `cast_${i + 1}_${suffix}`;
      }
    }
    seenCastIds.add(id);

    const sceneIds = Array.isArray(member.sceneIds)
      ? Array.from(
          new Set(member.sceneIds.map((sid) => sanitizeText(sid)).filter(Boolean))
        )
      : [];

    let assignedScenes = [];
    if (Array.isArray(member.assignedScenes)) {
      const seenAssignedKeys = new Set();
      for (let j = 0; j < member.assignedScenes.length; j += 1) {
        const assigned = member.assignedScenes[j];
        if (!isPlainObject(assigned)) {
          return {
            ok: false,
            error: 'Shared call sheet contains malformed scene assignment data.',
          };
        }
        const assignedNum = sanitizeText(assigned.sceneNumber);
        if (!assignedNum) continue;
        let assignedId = sanitizeText(assigned.id);
        if (!assignedId || seenAssignedKeys.has(assignedId)) {
          assignedId = `assigned_${i + 1}_${j + 1}`;
        }
        seenAssignedKeys.add(assignedId);
        assignedScenes.push({
          id: assignedId,
          sceneNumber: assignedNum,
          scheduledTime: sanitizeText(assigned.scheduledTime),
        });
      }
    } else if (sceneIds.length > 0) {
      assignedScenes = sceneIds
        .map((sid) => sceneById.get(sid))
        .filter(Boolean)
        .map((sc) => ({
          id: sc.id,
          sceneNumber: sc.sceneNumber,
          scheduledTime: sc.scheduledTime,
        }));
    }

    cast.push({
      id,
      actorName,
      characterName,
      callTime,
      sceneIds,
      assignedScenes,
    });
  }

  // Derive requiredCast on scenes when omitted (e.g. compact c2./z2. or legacy tokens)
  const requiredCastBySceneId = new Map();
  for (const member of cast) {
    const memberSceneIds = new Set(member.sceneIds);
    for (const assigned of member.assignedScenes) {
      if (assigned.id && sceneById.has(assigned.id)) {
        memberSceneIds.add(assigned.id);
      }
    }
    for (const sid of memberSceneIds) {
      if (!requiredCastBySceneId.has(sid)) {
        requiredCastBySceneId.set(sid, []);
      }
      requiredCastBySceneId.get(sid).push({
        id: member.id,
        actorName: member.actorName,
        characterName: member.characterName,
        callTime: member.callTime,
      });
    }
  }
  for (const sc of scenes) {
    if (!Array.isArray(sc.requiredCast)) {
      sc.requiredCast = requiredCastBySceneId.get(sc.id) || [];
    }
  }

  if (parsed.locations !== undefined && !isPlainObject(parsed.locations)) {
    return {
      ok: false,
      error: 'Shared call sheet contains malformed location metadata.',
    };
  }

  // Always derive additional locations strictly from validated scenes
  const additionalMap = new Map();
  for (const scene of scenes) {
    if (scene.useMainLocation) continue;
    const key = `${scene.resolvedLocation.toLowerCase()}||${scene.resolvedAddress.toLowerCase()}`;
    if (!additionalMap.has(key)) {
      additionalMap.set(key, {
        location: scene.resolvedLocation,
        address: scene.resolvedAddress,
        sceneNumbers: [],
      });
    }
    const entry = additionalMap.get(key);
    if (!entry.sceneNumbers.includes(scene.sceneNumber)) {
      entry.sceneNumbers.push(scene.sceneNumber);
    }
  }

  const additionalLocations = Array.from(additionalMap.values());

  const generatedAt = sanitizeText(parsed.generatedAt);

  return {
    ok: true,
    snapshot: {
      schemaVersion: 1,
      generatedAt,
      shoot,
      scenes,
      cast,
      locations: {
        main: {
          name: shoot.mainLocation,
          address: shoot.mainAddress,
        },
        additional: additionalLocations,
      },
    },
  };
}

function precheckIncomingShareToken(token) {
  if (typeof token !== 'string') {
    return {
      ok: false,
      error: 'This share link is missing a call sheet payload.',
    };
  }
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      error: 'This share link is missing a call sheet payload.',
    };
  }
  if (trimmedToken.length > URL_HARD_MAX_LENGTH) {
    return {
      ok: false,
      error: `This share link exceeds the ${URL_HARD_MAX_LENGTH}-character safety limit.`,
    };
  }
  return { ok: true, trimmedToken };
}

function decodeUncompressedJsonToNormalized(trimmedToken) {
  if (trimmedToken.startsWith(COMPACT_V2_PREFIX)) {
    const body = trimmedToken.slice(COMPACT_V2_PREFIX.length);
    const json = decodeUtf8Base64Url(body);
    const expanded = expandCompactV2Tuple(JSON.parse(json));
    if (!expanded) {
      throw new Error('Invalid compact v2 payload.');
    }
    return expanded;
  }

  const json = decodeUtf8Base64Url(trimmedToken);
  return JSON.parse(json);
}

/**
 * Synchronously decodes and strictly validates v1 (legacy JSON) or c2. (compact v2) tokens.
 * Returns { ok: true, snapshot } or { ok: false, error }.
 */
export function parseAndValidateShareToken(token) {
  const precheck = precheckIncomingShareToken(token);
  if (!precheck.ok) return precheck;

  if (precheck.trimmedToken.startsWith(COMPRESSED_V2_PREFIX)) {
    return {
      ok: false,
      error: 'Compressed share link requires async decoding.',
    };
  }

  let parsed;
  try {
    parsed = decodeUncompressedJsonToNormalized(precheck.trimmedToken);
  } catch {
    return {
      ok: false,
      error: 'This call sheet link is malformed, truncated, or corrupted.',
    };
  }

  return validateNormalizedDecodedPayload(parsed);
}

/**
 * Decodes and strictly validates z2. (deflate-raw compressed compact v2), c2. (compact v2),
 * and legacy v1 (eyJ...) share tokens into a sanitized read-only snapshot.
 */
export async function parseAndValidateShareTokenAsync(token) {
  const precheck = precheckIncomingShareToken(token);
  if (!precheck.ok) return precheck;

  const { trimmedToken } = precheck;
  if (!trimmedToken.startsWith(COMPRESSED_V2_PREFIX)) {
    return parseAndValidateShareToken(trimmedToken);
  }

  if (typeof DecompressionStream !== 'function') {
    return {
      ok: false,
      error: 'This browser cannot decompress compact share links. Open in a modern browser or request a PDF.',
    };
  }

  let parsed;
  try {
    const body = trimmedToken.slice(COMPRESSED_V2_PREFIX.length);
    const compressedBytes = decodeBase64UrlToBytes(body);
    const decompressedBytes = await runByteStreamTransform(
      new DecompressionStream('deflate-raw'),
      compressedBytes,
      MAX_DECOMPRESSED_BYTES
    );
    const json = new TextDecoder('utf-8', { fatal: true }).decode(decompressedBytes);
    const expanded = expandCompactV2Tuple(JSON.parse(json));
    if (!expanded) {
      throw new Error('Invalid compressed v2 payload.');
    }
    parsed = expanded;
  } catch {
    return {
      ok: false,
      error: 'This call sheet link is malformed, truncated, or corrupted.',
    };
  }

  return validateNormalizedDecodedPayload(parsed);
}

