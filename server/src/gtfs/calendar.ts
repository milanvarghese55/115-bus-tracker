import type { Calendar, CalendarDate, GtfsDataset } from "./dataset.ts";
import { weekdayName } from "../../../shared/time.ts";

/**
 * A service runs on a date when the weekly calendar says so, unless a
 * calendar_dates row removes it (exception_type 2) or adds it (exception_type 1).
 * Feeds often leave the weekly flags at 0 and list every operating day as an
 * added exception. Both shapes are valid GTFS.
 */
export function serviceRunsOn(
  calendar: Calendar | undefined,
  exceptions: CalendarDate[] | undefined,
  ymd: string,
): boolean {
  const rows = exceptions ?? [];
  if (rows.some((row) => row.date === ymd && row.exceptionType === 2)) return false;
  if (rows.some((row) => row.date === ymd && row.exceptionType === 1)) return true;
  if (!calendar) return false;
  if (ymd < calendar.startDate || ymd > calendar.endDate) return false;
  return calendar.days[weekdayName(ymd)];
}

export function isServiceActive(dataset: GtfsDataset, serviceId: string, ymd: string): boolean {
  return serviceRunsOn(dataset.calendars.get(serviceId), dataset.calendarDates.get(serviceId), ymd);
}
