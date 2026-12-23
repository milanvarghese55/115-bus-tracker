package ie.maynooth.transit.realtime;

import java.util.List;

public record TripUpdate(
    String tripId,
    String routeId,
    String scheduleRelationship,
    List<StopTimeUpdate> stopTimeUpdates) {

  public boolean cancelled() {
    return "CANCELED".equals(scheduleRelationship) || "CANCELLED".equals(scheduleRelationship);
  }
}
