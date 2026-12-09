/** Irish civil time. The NTA feed labels this Europe/London; the clocks match. */
export const DUBLIN_TZ = "Europe/Dublin";

export type Weekday =
  "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday";

const WEEKDAYS: Weekday[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export type DueIn = {
  minutes: number;
  label: string;
  imminent: boolean;
};

export function formatYmd(year: number, month: number, day: number): string {
  return `${year}${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}`;
}

export function parseYmd(ymd: string): { year: number; month: number; day: number } {
  if (!/^\d{8}$/.test(ymd)) {
    throw new Error(`Invalid GTFS date: ${ymd}`);
  }
  return {
    year: Number(ymd.slice(0, 4)),
    month: Number(ymd.slice(4, 6)),
    day: Number(ymd.slice(6, 8)),
  };
}

export function addCalendarDays(ymd: string, days: number): string {
  const { year, month, day } = parseYmd(ymd);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return formatYmd(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

export function weekdayName(ymd: string): Weekday {
  const { year, month, day } = parseYmd(ymd);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/**
 * GTFS allows hours of 24 or more so a trip that runs past midnight stays on
 * the service date it started on. "25:10:00" is 01:10 the next morning.
 */
export function parseGtfsClock(value: string): { hour: number; minute: number; second: number } {
  const match = /^(\d+):(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid GTFS time: ${value}`);
  }
  return { hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3]) };
}

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function zonedParts(utcMillis: number, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const part of dtf.formatToParts(new Date(utcMillis))) {
    map[part.type] = part.value;
  }
  // Some Intl builds report midnight as hour 24 on the previous day.
  let hour = Number(map.hour);
  let day = Number(map.day);
  let month = Number(map.month);
  let year = Number(map.year);
  if (hour === 24) {
    hour = 0;
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    year = next.getUTCFullYear();
    month = next.getUTCMonth() + 1;
    day = next.getUTCDate();
  }
  return {
    year,
    month,
    day,
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function timeZoneOffsetMs(utcMillis: number, timeZone: string): number {
  const parts = zonedParts(utcMillis, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - utcMillis;
}

/**
 * Convert a wall-clock time in `timeZone` to a UTC instant.
 * `hour` may be 24 or greater.
 */
export function zonedCivilToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const extraDays = Math.floor(hour / 24);
  const hourOfDay = hour % 24;
  const shifted = new Date(Date.UTC(year, month - 1, day + extraDays));
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth() + 1;
  const d = shifted.getUTCDate();
  const guess = Date.UTC(y, m - 1, d, hourOfDay, minute, second);
  const offset = timeZoneOffsetMs(guess, timeZone);
  let utc = guess - offset;
  const corrected = timeZoneOffsetMs(utc, timeZone);
  if (corrected !== offset) {
    utc = guess - corrected;
  }
  return new Date(utc);
}

export function gtfsTimeOnServiceDate(
  serviceDate: string,
  gtfsTime: string,
  timeZone: string,
): Date {
  const { year, month, day } = parseYmd(serviceDate);
  const clock = parseGtfsClock(gtfsTime);
  return zonedCivilToUtc(year, month, day, clock.hour, clock.minute, clock.second, timeZone);
}

export function civilDateInZone(instant: Date, timeZone: string): string {
  const parts = zonedParts(instant.getTime(), timeZone);
  return formatYmd(parts.year, parts.month, parts.day);
}

export function formatClock(instant: Date, timeZone = DUBLIN_TZ): string {
  const parts = zonedParts(instant.getTime(), timeZone);
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

/** Signed minute label such as "+4 min" or "-2 min". Quiet below about a minute. */
export function formatDelay(delaySeconds: number): string | null {
  if (Math.abs(delaySeconds) < 45) return null;
  const minutes = Math.round(delaySeconds / 60);
  if (minutes === 0) return null;
  if (minutes > 0) return `+${minutes} min`;
  return `${minutes} min`;
}

/**
 * Rounded minutes until `expected`. A bus that left under half a minute ago
 * still reads "Due", so the row does not vanish on the exact second.
 */
export function formatDueIn(expected: Date, now: Date): DueIn {
  const minutes = Math.round((expected.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) {
    return { minutes, label: "Due", imminent: true };
  }
  if (minutes < 60) {
    return {
      minutes,
      label: minutes === 1 ? "1 min" : `${minutes} min`,
      imminent: minutes <= 5,
    };
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourLabel = hours === 1 ? "1 hr" : `${hours} hr`;
  return {
    minutes,
    label: rest === 0 ? hourLabel : `${hourLabel} ${rest} min`,
    imminent: false,
  };
}
