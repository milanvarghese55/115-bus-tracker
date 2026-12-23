package ie.maynooth.transit.gtfs;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Same rule as the TypeScript board: a calendar_dates removal wins, then an
 * addition, then the weekly flags inside start_date/end_date.
 */
public final class ServiceCalendar {

  public record Weekly(
      String serviceId,
      boolean[] days,
      String startDate,
      String endDate) {}

  public record ExceptionDay(String serviceId, String date, int exceptionType) {}

  private final Map<String, Weekly> weekly = new HashMap<>();
  private final Map<String, List<ExceptionDay>> exceptions = new HashMap<>();

  public void addWeekly(Weekly row) {
    weekly.put(row.serviceId(), row);
  }

  public void addException(ExceptionDay row) {
    exceptions.computeIfAbsent(row.serviceId(), key -> new ArrayList<>()).add(row);
  }

  public boolean runsOn(String serviceId, String yyyymmdd) {
    List<ExceptionDay> rows = exceptions.getOrDefault(serviceId, List.of());
    for (ExceptionDay row : rows) {
      if (row.date().equals(yyyymmdd) && row.exceptionType() == 2) {
        return false;
      }
    }
    for (ExceptionDay row : rows) {
      if (row.date().equals(yyyymmdd) && row.exceptionType() == 1) {
        return true;
      }
    }
    Weekly calendar = weekly.get(serviceId);
    if (calendar == null) {
      return false;
    }
    if (yyyymmdd.compareTo(calendar.startDate()) < 0 || yyyymmdd.compareTo(calendar.endDate()) > 0) {
      return false;
    }
    LocalDate date = GtfsTime.parseDate(yyyymmdd);
    int index = date.getDayOfWeek().getValue() - 1; // Monday = 0
    return calendar.days()[index];
  }

  public static boolean[] parseDays(Map<String, String> row) {
    return new boolean[] {
      "1".equals(row.get("monday")),
      "1".equals(row.get("tuesday")),
      "1".equals(row.get("wednesday")),
      "1".equals(row.get("thursday")),
      "1".equals(row.get("friday")),
      "1".equals(row.get("saturday")),
      "1".equals(row.get("sunday"))
    };
  }

  public static String dayType(DayOfWeek day) {
    if (day == DayOfWeek.SATURDAY) {
      return "SATURDAY";
    }
    if (day == DayOfWeek.SUNDAY) {
      return "SUNDAY";
    }
    return "WEEKDAY";
  }

  /** Monday 00:00 = 0, Sunday 23:00 = 167. */
  public static int hourOfWeek(DayOfWeek day, int hour) {
    return (day.getValue() - 1) * 24 + hour;
  }
}
