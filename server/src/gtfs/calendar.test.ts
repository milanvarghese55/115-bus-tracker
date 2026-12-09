import { describe, expect, it } from "vitest";
import { serviceRunsOn } from "./calendar.ts";
import type { Calendar, CalendarDate } from "./dataset.ts";

const weekday: Calendar = {
  serviceId: "week",
  startDate: "20261201",
  endDate: "20261231",
  days: {
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    sunday: false,
  },
};

describe("serviceRunsOn", () => {
  it("follows the weekly calendar inside the date range", () => {
    expect(serviceRunsOn(weekday, [], "20261209")).toBe(true);
    expect(serviceRunsOn(weekday, [], "20261213")).toBe(false);
  });

  it("rejects dates outside the calendar range", () => {
    expect(serviceRunsOn(weekday, [], "20261130")).toBe(false);
    expect(serviceRunsOn(weekday, [], "20270101")).toBe(false);
  });

  it("lets an exception remove a day the calendar would have run", () => {
    const removed: CalendarDate[] = [{ serviceId: "week", date: "20261209", exceptionType: 2 }];
    expect(serviceRunsOn(weekday, removed, "20261209")).toBe(false);
  });

  it("lets an exception add a day the calendar would have skipped", () => {
    const added: CalendarDate[] = [{ serviceId: "week", date: "20261213", exceptionType: 1 }];
    expect(serviceRunsOn(weekday, added, "20261213")).toBe(true);
  });

  it("runs a service that only exists as added dates", () => {
    const added: CalendarDate[] = [{ serviceId: "once", date: "20261225", exceptionType: 1 }];
    expect(serviceRunsOn(undefined, added, "20261225")).toBe(true);
    expect(serviceRunsOn(undefined, added, "20261226")).toBe(false);
  });
});
