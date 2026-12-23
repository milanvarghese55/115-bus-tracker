package ie.maynooth.transit.realtime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

class GtfsRtParserTest {

  private final GtfsRtParser parser = new GtfsRtParser();

  @Test
  void parsesCamelCaseTripUpdate() throws Exception {
    String json = Files.readString(Path.of("src/test/resources/fixtures/snapshot.json"));
    FeedMessage feed = parser.parse(json);
    assertEquals(1796803200L, feed.timestamp());
    assertEquals(1, feed.tripUpdates().size());
    TripUpdate update = feed.tripUpdates().get(0);
    assertEquals("trip-am", update.tripId());
    assertEquals(180, update.stopTimeUpdates().get(0).delaySeconds());
  }

  @Test
  void acceptsSnakeCaseAndNumericEnums() throws Exception {
    String json =
        """
        {
          "header": { "timestamp": "1796803200" },
          "entity": [
            {
              "id": "v1",
              "trip_update": {
                "trip": {
                  "trip_id": "trip-am",
                  "route_id": "2_115_c_a",
                  "schedule_relationship": 3
                },
                "stop_time_update": [
                  { "stop_id": "8310B103381", "stop_sequence": 1, "schedule_relationship": 1 }
                ]
              }
            }
          ]
        }
        """;
    FeedMessage feed = parser.parse(json);
    TripUpdate update = feed.tripUpdates().get(0);
    assertTrue(update.cancelled());
    assertTrue(update.stopTimeUpdates().get(0).skipped());
  }

  @Test
  void parsesVehiclePosition() throws Exception {
    String json =
        """
        {
          "entity": [
            {
              "id": "bus-9",
              "vehicle": {
                "trip": { "tripId": "trip-am", "routeId": "2_115_c_a" },
                "position": { "latitude": 53.41, "longitude": -6.82, "bearing": 90 },
                "vehicle": { "id": "bus-9", "label": "115" }
              }
            }
          ]
        }
        """;
    FeedMessage feed = parser.parse(json);
    assertEquals(1, feed.vehicles().size());
    assertEquals("bus-9", feed.vehicles().get(0).id());
    assertEquals(53.41, feed.vehicles().get(0).latitude(), 1e-9);
  }
}
