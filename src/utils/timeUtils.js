const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const STRICT_ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const STRICT_24H_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Parses a "YYYY-MM-DD" date string into { year, month, day } using explicit
 * component parsing to prevent UTC-vs-local timezone shifts, returning null if invalid.
 */
export function parseIsoDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const match = STRICT_ISO_DATE_RE.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day, utcDate };
}

/**
 * Checks whether a string is a valid calendar date in "YYYY-MM-DD" format.
 */
export function isValidIsoDate(dateStr) {
  return parseIsoDate(dateStr) !== null;
}

/**
 * Checks whether a string is a valid 24-hour "HH:mm" time (00:00..23:59).
 */
export function isValid24hTime(timeStr) {
  if (typeof timeStr !== 'string') return false;
  return STRICT_24H_TIME_RE.test(timeStr.trim());
}

/**
 * Formats a "YYYY-MM-DD" date string as e.g. "Sun, 20 Dec 2026" using UTC
 * calendar math so local timezone offsets never shift the displayed day.
 * Returns "" if the input is invalid.
 */
export function formatDateDisplay(dateStr) {
  const parsed = parseIsoDate(dateStr);
  if (!parsed) return '';

  const weekday = WEEKDAY_NAMES[parsed.utcDate.getUTCDay()];
  const day = String(parsed.day).padStart(2, '0');
  const month = MONTH_NAMES[parsed.month - 1];
  return `${weekday}, ${day} ${month} ${parsed.year}`;
}

/**
 * Formats a 24-hour "HH:mm" time string into 12-hour AM/PM display
 * (e.g. "07:00 AM", "12:00 PM", "12:15 AM", "02:30 PM"). Returns "" if invalid.
 */
export function formatTime12h(timeStr) {
  if (!isValid24hTime(timeStr)) return '';
  const [hourStr, minuteStr] = timeStr.trim().split(':');
  const hour24 = Number(hourStr);
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${minuteStr} ${period}`;
}

/**
 * Formats a 24-hour "HH:mm" time string according to preference ('12h' or '24h').
 * Returns "" if invalid.
 */
export function formatTimeDisplay(timeStr, timeFormat = '12h') {
  if (!isValid24hTime(timeStr)) return '';
  if (timeFormat === '24h') {
    return timeStr.trim();
  }
  return formatTime12h(timeStr);
}

/**
 * Returns today's local calendar date formatted as "YYYY-MM-DD" (never shifted by UTC).
 */
export function getTodayLocalIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a 24-hour "HH:mm" string into minutes since midnight (0..1439),
 * or Infinity if the input is invalid.
 */
export function timeToMinutes(timeStr) {
  if (!isValid24hTime(timeStr)) return Infinity;
  const [hourStr, minuteStr] = timeStr.trim().split(':');
  return Number(hourStr) * 60 + Number(minuteStr);
}

/**
 * Numeric chronological comparator for two "HH:mm" time strings.
 * Invalid times sort after valid times, and equal values return 0.
 */
export function compareTimesChronologically(a, b) {
  const minA = timeToMinutes(a);
  const minB = timeToMinutes(b);
  if (minA === minB) return 0;
  return minA < minB ? -1 : 1;
}

/**
 * Sorts an array of items chronologically by a time field without mutating the
 * input and while preserving original relative order on ties.
 */
function sortByTimeField(items, field) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const cmp = compareTimesChronologically(a.item?.[field], b.item?.[field]);
      return cmp !== 0 ? cmp : a.index - b.index;
    })
    .map((entry) => entry.item);
}

/**
 * Returns a new array of scenes sorted chronologically by scheduledTime,
 * preserving original order on ties.
 */
export function sortScenesChronologically(scenes) {
  return sortByTimeField(scenes, 'scheduledTime');
}

/**
 * Returns a new array of cast members sorted chronologically by callTime,
 * preserving original order on ties.
 */
export function sortCastChronologically(cast) {
  return sortByTimeField(cast, 'callTime');
}

/**
 * Parses common time formats ("08:00 AM", "8:00 am", "2 PM", "14:30", "0830")
 * into zero-padded 24-hour "HH:mm", or null when invalid.
 */
export function parseTimeStringTo24h(raw) {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().replace(/\s+/g, ' ');
  if (!normalized) return null;

  // 12-hour format with AM/PM (e.g. "08:00 AM", "8:00 am", "2 PM", "2:30pm")
  const match12h = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(normalized);
  if (match12h) {
    const hour12 = Number(match12h[1]);
    const minutes = match12h[2] !== undefined ? Number(match12h[2]) : 0;
    const period = match12h[3].toUpperCase();

    if (hour12 < 1 || hour12 > 12 || minutes < 0 || minutes > 59) {
      return null;
    }

    let hour24 = hour12;
    if (period === 'AM') {
      hour24 = hour12 === 12 ? 0 : hour12;
    } else {
      hour24 = hour12 === 12 ? 12 : hour12 + 12;
    }

    return `${String(hour24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  // 24-hour colon format (e.g. "14:30", "8:05", "00:00")
  const match24h = /^(\d{1,2}):(\d{2})$/.exec(normalized);
  if (match24h) {
    const hour24 = Number(match24h[1]);
    const minutes = Number(match24h[2]);
    if (hour24 < 0 || hour24 > 23 || minutes < 0 || minutes > 59) {
      return null;
    }
    return `${String(hour24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  // Compact 4-digit 24-hour format (e.g. "0830", "1430")
  const matchCompact = /^(\d{4})$/.exec(normalized);
  if (matchCompact) {
    const hour24 = Number(normalized.slice(0, 2));
    const minutes = Number(normalized.slice(2, 4));
    if (hour24 < 0 || hour24 > 23 || minutes < 0 || minutes > 59) {
      return null;
    }
    return `${String(hour24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  return null;
}

