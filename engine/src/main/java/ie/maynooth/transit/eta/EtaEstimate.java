package ie.maynooth.transit.eta;

import ie.maynooth.transit.stats.ConfidenceTier;
import ie.maynooth.transit.stats.DelaySummary;

/**
 * Probabilistic arrival window. Times are ISO-8601 strings so the DTO stays
 * independent of Jackson configuration.
 */
public record EtaEstimate(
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
    DelaySummary destinationDistribution) {}
