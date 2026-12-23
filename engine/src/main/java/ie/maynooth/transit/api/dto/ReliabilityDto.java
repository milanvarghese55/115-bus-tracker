package ie.maynooth.transit.api.dto;

import java.util.List;

public record ReliabilityDto(
    String mode, String dataLabel, String routeId, int directionId, List<ReliabilityRowDto> rows) {

  public record ReliabilityRowDto(
      String stopId,
      String stopName,
      int hourOfWeek,
      int n,
      double meanDelaySeconds,
      double p50Seconds,
      double p90Seconds) {}
}
