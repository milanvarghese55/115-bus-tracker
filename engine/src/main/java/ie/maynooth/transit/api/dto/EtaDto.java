package ie.maynooth.transit.api.dto;

import ie.maynooth.transit.eta.FallbackLevel;
import ie.maynooth.transit.stats.ConfidenceTier;

public record EtaDto(
    String mode,
    String dataLabel,
    String tripId,
    String stopId,
    String destinationStopId,
    int directionId,
    String scheduledArrival,
    String etaP50,
    String etaP90,
    String etaP95,
    int predictedDelayP50Seconds,
    int predictedDelayP90Seconds,
    int predictedDelayP95Seconds,
    Integer liveDelaySeconds,
    FallbackLevel fallbackLevel,
    ConfidenceTier confidence,
    int sampleSize) {}
