package ie.maynooth.transit.eta;

import ie.maynooth.transit.stats.ConfidenceTier;
import ie.maynooth.transit.stats.DelayStatistics;
import ie.maynooth.transit.stats.DelaySummary;
import java.time.Instant;

/**
 * Combines a live delay (if the feed has one) with historical remaining-segment
 * delay percentiles. Pure Java: no Spring.
 *
 * <p>If the bus is already {@code liveDelay} seconds late at the boarding stop,
 * the extra delay still expected on the remaining segment is the destination
 * percentile minus the boarding-stop median. The predicted delay is never
 * allowed to be smaller than the live delay already observed, because a bus
 * cannot become less late than it already is without a new observation.
 *
 * <p>When the destination sample is too small, the caller is expected to have
 * already walked the fallback hierarchy. This class only turns a chosen
 * distribution into an arrival window.
 */
public final class ProbabilisticEtaEngine {

  private ProbabilisticEtaEngine() {}

  public static EtaEstimate estimate(
      Instant scheduledArrival,
      Integer liveDelaySeconds,
      DelaySummary boardingDistribution,
      DelaySummary destinationDistribution,
      FallbackLevel fallbackLevel) {
    DelaySummary dest =
        destinationDistribution == null ? DelaySummary.empty() : destinationDistribution;
    FallbackLevel level = dest.n() == 0 ? FallbackLevel.TIMETABLE : fallbackLevel;
    ConfidenceTier confidence =
        dest.n() == 0 ? ConfidenceTier.TIMETABLE : dest.confidence();

    int extraP50 = remainingExtra(boardingDistribution, dest.p50Seconds());
    int extraP90 = remainingExtra(boardingDistribution, dest.p90Seconds());
    int extraP95 = remainingExtra(boardingDistribution, dest.p95Seconds());

    int predictedP50;
    int predictedP90;
    int predictedP95;
    if (liveDelaySeconds != null) {
      predictedP50 = Math.max(liveDelaySeconds, liveDelaySeconds + extraP50);
      predictedP90 = Math.max(predictedP50, liveDelaySeconds + extraP90);
      predictedP95 = Math.max(predictedP90, liveDelaySeconds + extraP95);
    } else if (dest.n() == 0) {
      predictedP50 = 0;
      predictedP90 = 0;
      predictedP95 = 0;
    } else {
      predictedP50 = (int) Math.round(dest.p50Seconds());
      predictedP90 = (int) Math.round(dest.p90Seconds());
      predictedP95 = (int) Math.round(dest.p95Seconds());
    }

    Instant etaP50 = scheduledArrival.plusSeconds(predictedP50);
    Instant etaP90 = scheduledArrival.plusSeconds(predictedP90);
    Instant etaP95 = scheduledArrival.plusSeconds(predictedP95);

    return new EtaEstimate(
        scheduledArrival.toString(),
        etaP50.toString(),
        etaP90.toString(),
        etaP95.toString(),
        predictedP50,
        predictedP90,
        predictedP95,
        liveDelaySeconds,
        level,
        confidence,
        dest.n() == 0 ? DelayStatistics.summarize(new int[0]) : dest);
  }

  /**
   * Extra delay still expected after the boarding stop. If we have no boarding
   * sample, treat the destination percentile as the remaining delay itself
   * only when there is no live delay; with a live delay the extra is 0 so we
   * do not invent corridor growth.
   */
  static int remainingExtra(DelaySummary boarding, double destinationPercentile) {
    if (boarding == null || boarding.n() == 0) {
      return 0;
    }
    return (int) Math.round(destinationPercentile - boarding.p50Seconds());
  }
}
