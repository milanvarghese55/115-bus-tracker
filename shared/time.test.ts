import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  civilDateInZone,
  formatClock,
  formatDelay,
  formatDueIn,
  gtfsTimeOnServiceDate,
  parseGtfsClock,
  weekdayName,
} from "./time.ts";

describe("GTFS clocks and Dublin time", () => {
  it("parses a normal clock and a past-midnight GTFS clock", () => {
    expect(parseGtfsClock("08:05:00")).toEqual({ hour: 8, minute: 5, second: 0 });
    expect(parseGtfsClock("25:10:00")).toEqual({ hour: 25, minute: 10, second: 0 });
  });

  it("rejects a clock that is not HH:MM:SS", () => {
    expect(() => parseGtfsClock("8:05")).toThrow(/Invalid GTFS time/);
  });

  it("keeps a winter morning in Greenwich Mean Time", () => {
    const instant = gtfsTimeOnServiceDate("20261209", "08:30:00", "Europe/Dublin");
    expect(instant.toISOString()).toBe("2026-12-09T08:30:00.000Z");
  });

  it("shifts a summer morning back by one hour", () => {
    const instant = gtfsTimeOnServiceDate("20260615", "08:30:00", "Europe/Dublin");
    expect(instant.toISOString()).toBe("2026-06-15T07:30:00.000Z");
  });

  it("rolls 25:10 onto the next morning", () => {
    const instant = gtfsTimeOnServiceDate("20261209", "25:10:00", "Europe/Dublin");
    expect(instant.toISOString()).toBe("2026-12-10T01:10:00.000Z");
    expect(formatClock(instant)).toBe("01:10");
  });

  it("reads the civil date in Dublin, including after midnight in summer", () => {
    expect(civilDateInZone(new Date("2026-12-09T23:30:00Z"), "Europe/Dublin")).toBe("20261209");
    expect(civilDateInZone(new Date("2026-06-15T23:30:00Z"), "Europe/Dublin")).toBe("20260616");
  });

  it("names weekdays from the calendar date, not the server's timezone", () => {
    expect(weekdayName("20261209")).toBe("wednesday");
    expect(weekdayName("20261213")).toBe("sunday");
    expect(addCalendarDays("20261231", 1)).toBe("20270101");
  });

  it("formats clocks with a leading zero", () => {
    expect(formatClock(new Date("2026-12-09T08:05:00Z"))).toBe("08:05");
  });
});

describe("due-in and delay labels", () => {
  const now = new Date("2026-12-09T08:00:00Z");

  it("says Due when the bus is now or a few seconds ago", () => {
    expect(formatDueIn(now, now).label).toBe("Due");
    expect(formatDueIn(new Date(now.getTime() - 20_000), now).label).toBe("Due");
  });

  it("rounds to minutes and then hours", () => {
    expect(formatDueIn(new Date(now.getTime() + 4 * 60_000 + 20_000), now)).toMatchObject({
      minutes: 4,
      label: "4 min",
      imminent: true,
    });
    expect(formatDueIn(new Date(now.getTime() + 60 * 60_000), now).label).toBe("1 hr");
    expect(formatDueIn(new Date(now.getTime() + 90 * 60_000), now).label).toBe("1 hr 30 min");
  });

  it("formats a signed delay in whole minutes", () => {
    expect(formatDelay(0)).toBeNull();
    expect(formatDelay(30)).toBeNull();
    expect(formatDelay(180)).toBe("+3 min");
    expect(formatDelay(-120)).toBe("-2 min");
  });
});
