package ie.maynooth.transit.api.dto;

import ie.maynooth.transit.eta.FallbackLevel;
import ie.maynooth.transit.stats.ConfidenceInterval;
import ie.maynooth.transit.stats.ConfidenceTier;

public record DistributionDto(
    String mode,
    String dataLabel,
    String routeId,
    String stopId,
    int directionId,
    Integer hourOfWeek,
    String dayType,
    int n,
    double meanSeconds,
    double sampleStdDevSeconds,
    double p50Seconds,
    double p90Seconds,
    double p95Seconds,
    double onTimeRate,
    ConfidenceInterval meanCi95,
    ConfidenceInterval onTimeWilsonCi95,
    ConfidenceTier confidence,
    FallbackLevel fallbackLevel) {}
