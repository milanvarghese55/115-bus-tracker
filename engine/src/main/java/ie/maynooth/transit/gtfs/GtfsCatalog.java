package ie.maynooth.transit.gtfs;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** In-memory copy of the trimmed route 115 GTFS extract. */
public final class GtfsCatalog {

  public record Route(String routeId, String shortName, String longName) {}

  public record Stop(String stopId, String code, String name, double lat, double lon) {}

  public record Trip(
      String tripId, String routeId, String serviceId, String headsign, int directionId) {}

  public record StopTime(
      String tripId, String stopId, int stopSequence, String arrivalTime, String departureTime) {}

  private final Map<String, Route> routes = new HashMap<>();
  private final Map<String, Stop> stops = new HashMap<>();
  private final Map<String, Trip> trips = new HashMap<>();
  private final Map<String, List<StopTime>> stopTimesByTrip = new HashMap<>();
  private final ServiceCalendar calendar = new ServiceCalendar();

  public static GtfsCatalog load(Path dir) throws IOException {
    GtfsCatalog catalog = new GtfsCatalog();
    for (Map<String, String> row : GtfsCsv.read(dir.resolve("routes.txt"))) {
      catalog.routes.put(
          row.get("route_id"),
          new Route(row.get("route_id"), row.get("route_short_name"), row.get("route_long_name")));
    }
    for (Map<String, String> row : GtfsCsv.read(dir.resolve("stops.txt"))) {
      catalog.stops.put(
          row.get("stop_id"),
          new Stop(
              row.get("stop_id"),
              row.getOrDefault("stop_code", ""),
              row.get("stop_name"),
              parseDouble(row.get("stop_lat")),
              parseDouble(row.get("stop_lon"))));
    }
    for (Map<String, String> row : GtfsCsv.read(dir.resolve("trips.txt"))) {
      catalog.trips.put(
          row.get("trip_id"),
          new Trip(
              row.get("trip_id"),
              row.get("route_id"),
              row.get("service_id"),
              row.get("trip_headsign"),
              Integer.parseInt(row.get("direction_id"))));
    }
    for (Map<String, String> row : GtfsCsv.read(dir.resolve("stop_times.txt"))) {
      StopTime stopTime =
          new StopTime(
              row.get("trip_id"),
              row.get("stop_id"),
              Integer.parseInt(row.get("stop_sequence")),
              row.get("arrival_time"),
              row.get("departure_time"));
      catalog
          .stopTimesByTrip
          .computeIfAbsent(stopTime.tripId(), key -> new ArrayList<>())
          .add(stopTime);
    }
    for (List<StopTime> times : catalog.stopTimesByTrip.values()) {
      times.sort((a, b) -> Integer.compare(a.stopSequence(), b.stopSequence()));
    }
    Path calendarFile = dir.resolve("calendar.txt");
    if (calendarFile.toFile().exists()) {
      for (Map<String, String> row : GtfsCsv.read(calendarFile)) {
        catalog.calendar.addWeekly(
            new ServiceCalendar.Weekly(
                row.get("service_id"),
                ServiceCalendar.parseDays(row),
                row.get("start_date"),
                row.get("end_date")));
      }
    }
    Path datesFile = dir.resolve("calendar_dates.txt");
    if (datesFile.toFile().exists()) {
      for (Map<String, String> row : GtfsCsv.read(datesFile)) {
        catalog.calendar.addException(
            new ServiceCalendar.ExceptionDay(
                row.get("service_id"),
                row.get("date"),
                Integer.parseInt(row.get("exception_type"))));
      }
    }
    return catalog;
  }

  public Map<String, Route> routes() {
    return routes;
  }

  public Map<String, Stop> stops() {
    return stops;
  }

  public Map<String, Trip> trips() {
    return trips;
  }

  public List<StopTime> stopTimes(String tripId) {
    return stopTimesByTrip.getOrDefault(tripId, List.of());
  }

  public ServiceCalendar calendar() {
    return calendar;
  }

  public boolean knowsTrip(String tripId) {
    return trips.containsKey(tripId);
  }

  public boolean knowsRoute(String routeId) {
    return routeId != null && routes.containsKey(routeId);
  }

  private static double parseDouble(String value) {
    if (value == null || value.isBlank()) {
      return 0;
    }
    return Double.parseDouble(value);
  }
}
