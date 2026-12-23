package ie.maynooth.transit.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * Reads the NTA GTFS-Realtime JSON mapping. Accepts camelCase and snake_case
 * field names, and relationship enums as strings or integers, matching the
 * existing TypeScript parser.
 */
public final class GtfsRtParser {

  private final ObjectMapper mapper;

  public GtfsRtParser(ObjectMapper mapper) {
    this.mapper = mapper;
  }

  public GtfsRtParser() {
    this(new ObjectMapper());
  }

  public FeedMessage parse(String json) throws IOException {
    return parse(mapper.readTree(json));
  }

  public FeedMessage parse(JsonNode root) {
    List<TripUpdate> tripUpdates = new ArrayList<>();
    List<VehiclePosition> vehicles = new ArrayList<>();
    JsonNode entities = root.path("entity");
    if (entities.isArray()) {
      for (JsonNode entity : entities) {
        JsonNode tripUpdate = field(entity, "tripUpdate", "trip_update");
        if (tripUpdate != null && tripUpdate.isObject()) {
          TripUpdate parsed = parseTripUpdate(tripUpdate);
          if (parsed != null) {
            tripUpdates.add(parsed);
          }
        }
        JsonNode vehicle = field(entity, "vehicle", "vehicle");
        if (vehicle != null && vehicle.isObject() && (tripUpdate == null || tripUpdate.isMissingNode())) {
          VehiclePosition parsed = parseVehicle(entity, vehicle);
          if (parsed != null) {
            vehicles.add(parsed);
          }
        }
      }
    }
    JsonNode header = field(root, "header", "header");
    Long timestamp = header == null ? null : asLong(field(header, "timestamp", "timestamp"));
    return new FeedMessage(timestamp, tripUpdates, vehicles);
  }

  private TripUpdate parseTripUpdate(JsonNode tripUpdate) {
    JsonNode trip = field(tripUpdate, "trip", "trip");
    String tripId = trip == null ? null : asText(field(trip, "tripId", "trip_id"));
    if (tripId == null) {
      return null;
    }
    List<StopTimeUpdate> updates = new ArrayList<>();
    JsonNode stopTimes = field(tripUpdate, "stopTimeUpdate", "stop_time_update");
    if (stopTimes != null && stopTimes.isArray()) {
      for (JsonNode item : stopTimes) {
        StopTimeUpdate parsed = parseStopTimeUpdate(item);
        if (parsed != null) {
          updates.add(parsed);
        }
      }
    }
    String routeId = trip == null ? null : asText(field(trip, "routeId", "route_id"));
    String relationship =
        tripRelationship(trip == null ? null : field(trip, "scheduleRelationship", "schedule_relationship"));
    return new TripUpdate(tripId, routeId, relationship, updates);
  }

  private StopTimeUpdate parseStopTimeUpdate(JsonNode record) {
    if (record == null || !record.isObject()) {
      return null;
    }
    JsonNode arrival = field(record, "arrival", "arrival");
    JsonNode departure = field(record, "departure", "departure");
    return new StopTimeUpdate(
        asText(field(record, "stopId", "stop_id")),
        asInt(field(record, "stopSequence", "stop_sequence")),
        arrival == null ? null : asInt(field(arrival, "delay", "delay")),
        arrival == null ? null : asUnix(field(arrival, "time", "time")),
        departure == null ? null : asInt(field(departure, "delay", "delay")),
        departure == null ? null : asUnix(field(departure, "time", "time")),
        stopRelationship(field(record, "scheduleRelationship", "schedule_relationship")));
  }

  private VehiclePosition parseVehicle(JsonNode entity, JsonNode vehicle) {
    JsonNode position = field(vehicle, "position", "position");
    if (position == null) {
      return null;
    }
    Double latitude = asDouble(field(position, "latitude", "latitude"));
    Double longitude = asDouble(field(position, "longitude", "longitude"));
    if (latitude == null || longitude == null) {
      return null;
    }
    JsonNode trip = field(vehicle, "trip", "trip");
    JsonNode descriptor = field(vehicle, "vehicle", "vehicle");
    String id = asText(field(entity, "id", "id"));
    if (id == null && descriptor != null) {
      id = asText(field(descriptor, "id", "id"));
    }
    if (id == null) {
      id = "vehicle";
    }
    return new VehiclePosition(
        id,
        trip == null ? null : asText(field(trip, "tripId", "trip_id")),
        trip == null ? null : asText(field(trip, "routeId", "route_id")),
        latitude,
        longitude,
        asDouble(field(position, "bearing", "bearing")),
        descriptor == null ? null : asText(field(descriptor, "label", "label")),
        asUnix(field(vehicle, "timestamp", "timestamp")));
  }

  static String tripRelationship(JsonNode value) {
    String text = enumName(value);
    if (text.equals("3") || text.equals("CANCELED") || text.equals("CANCELLED") || text.equals("DELETED")) {
      return "CANCELED";
    }
    if (text.equals("1") || text.equals("ADDED")) {
      return "ADDED";
    }
    if (text.equals("2") || text.equals("UNSCHEDULED")) {
      return "UNSCHEDULED";
    }
    return "SCHEDULED";
  }

  static String stopRelationship(JsonNode value) {
    String text = enumName(value);
    if (text.equals("1") || text.equals("SKIPPED")) {
      return "SKIPPED";
    }
    if (text.equals("2") || text.equals("NO_DATA")) {
      return "NO_DATA";
    }
    return "SCHEDULED";
  }

  private static String enumName(JsonNode value) {
    if (value == null || value.isNull() || value.isMissingNode()) {
      return "";
    }
    if (value.isNumber()) {
      return String.valueOf(value.asInt());
    }
    return value.asText("").trim().toUpperCase();
  }

  private static JsonNode field(JsonNode record, String camel, String snake) {
    if (record == null) {
      return null;
    }
    if (record.has(camel)) {
      return record.get(camel);
    }
    if (record.has(snake)) {
      return record.get(snake);
    }
    return null;
  }

  private static String asText(JsonNode value) {
    if (value == null || value.isNull() || value.isMissingNode()) {
      return null;
    }
    if (value.isNumber()) {
      return value.asText();
    }
    String text = value.asText();
    return text == null || text.isBlank() ? null : text;
  }

  private static Integer asInt(JsonNode value) {
    Long number = asLong(value);
    return number == null ? null : number.intValue();
  }

  private static Long asLong(JsonNode value) {
    if (value == null || value.isNull() || value.isMissingNode()) {
      return null;
    }
    if (value.isNumber()) {
      return value.asLong();
    }
    if (value.isTextual()) {
      try {
        return Long.parseLong(value.asText().trim());
      } catch (NumberFormatException ignored) {
        return null;
      }
    }
    return null;
  }

  private static Double asDouble(JsonNode value) {
    if (value == null || value.isNull() || value.isMissingNode()) {
      return null;
    }
    if (value.isNumber()) {
      return value.asDouble();
    }
    if (value.isTextual()) {
      try {
        return Double.parseDouble(value.asText().trim());
      } catch (NumberFormatException ignored) {
        return null;
      }
    }
    return null;
  }

  private static Long asUnix(JsonNode value) {
    Long numeric = asLong(value);
    if (numeric == null) {
      return null;
    }
    return numeric > 10_000_000_000L ? numeric / 1000 : numeric;
  }
}
