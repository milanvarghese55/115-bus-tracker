package ie.maynooth.transit.api.dto;

import ie.maynooth.transit.eta.FallbackLevel;
import ie.maynooth.transit.stats.ConfidenceInterval;
import ie.maynooth.transit.stats.ConfidenceTier;
import java.util.List;

public record BoardDto(
    String mode,
    String dataLabel,
    String stopId,
    String stopName,
    int directionId,
    DistributionSummary distribution,
    List<BoardRowDto> departures) {

  public record DistributionSummary(
      int n,
      double meanSeconds,
      double p50Seconds,
      double p90Seconds,
      double p95Seconds,
      double onTimeRate,
      ConfidenceInterval onTimeWilsonCi95,
      ConfidenceTier confidence,
      FallbackLevel fallbackLevel) {}

  public record BoardRowDto(
      String tripId,
      String routeShortName,
      String headsign,
      String scheduled,
      String etaP50,
      String etaP90,
      String etaP95,
      Integer liveDelaySeconds,
      ConfidenceTier confidence,
      FallbackLevel fallbackLevel) {}
}
