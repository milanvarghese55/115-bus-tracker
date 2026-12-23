package ie.maynooth.transit.realtime;

public record StopTimeUpdate(
    String stopId,
    Integer stopSequence,
    Integer arrivalDelay,
    Long arrivalTime,
    Integer departureDelay,
    Long departureTime,
    String scheduleRelationship) {

  public boolean skipped() {
    return "SKIPPED".equals(scheduleRelationship);
  }

  public Integer delaySeconds() {
    if (departureDelay != null) {
      return departureDelay;
    }
    return arrivalDelay;
  }
}
