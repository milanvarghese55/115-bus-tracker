package ie.maynooth.transit.gtfs;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * GTFS clocks can run past 24:00. 25:10:00 is 01:10 the next morning on the
 * same service date.
 */
public final class GtfsTime {

  private GtfsTime() {}

  public static ZonedDateTime toZonedDateTime(String yyyymmdd, String gtfsClock, ZoneId zone) {
    LocalDate date = parseDate(yyyymmdd);
    String[] parts = gtfsClock.split(":");
    int hour = Integer.parseInt(parts[0]);
    int minute = Integer.parseInt(parts[1]);
    int second = parts.length > 2 ? Integer.parseInt(parts[2]) : 0;
    int extraDays = hour / 24;
    int hourOfDay = hour % 24;
    try {
      LocalTime time = LocalTime.of(hourOfDay, minute, second);
      return date.plusDays(extraDays).atTime(time).atZone(zone);
    } catch (DateTimeException ex) {
      throw new IllegalArgumentException("Bad GTFS time " + gtfsClock, ex);
    }
  }

  public static LocalDate parseDate(String yyyymmdd) {
    return LocalDate.of(
        Integer.parseInt(yyyymmdd.substring(0, 4)),
        Integer.parseInt(yyyymmdd.substring(4, 6)),
        Integer.parseInt(yyyymmdd.substring(6, 8)));
  }

  public static String formatDate(LocalDate date) {
    return String.format("%04d%02d%02d", date.getYear(), date.getMonthValue(), date.getDayOfMonth());
  }
}
