package ie.maynooth.transit.stats;

/**
 * Empirical delay distribution for one bucket of observations.
 *
 * <p>delaySeconds are signed: negative means early, positive means late.
 */
public record DelaySummary(
    int n,
    double meanSeconds,
    double sampleStdDevSeconds,
    double p50Seconds,
    double p90Seconds,
    double p95Seconds,
    double onTimeRate,
    ConfidenceInterval meanCi95,
    ConfidenceInterval onTimeWilsonCi95,
    ConfidenceTier confidence) {

  public static DelaySummary empty() {
    return new DelaySummary(
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        new ConfidenceInterval(0, 0),
        new ConfidenceInterval(0, 0),
        ConfidenceTier.TIMETABLE);
  }
}
