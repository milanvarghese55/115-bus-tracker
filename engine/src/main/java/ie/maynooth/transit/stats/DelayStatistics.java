package ie.maynooth.transit.stats;

import java.util.Arrays;

/**
 * Pure-Java delay statistics. No Spring, no JDBC. Every formula is the one
 * taught in ST221, so a unit test can check it against a hand calculation.
 *
 * <p>Percentiles use the nearest-rank method: sort the sample, then take the
 * value at rank ceil(p * n), with ranks counted from 1.
 *
 * <p>On time means delay &lt;= 120 seconds, matching the departure-board rule
 * that a delay under two minutes is not highlighted.
 */
public final class DelayStatistics {

  public static final int ON_TIME_THRESHOLD_SECONDS = 120;
  public static final int HIGH_CONFIDENCE_N = 30;
  public static final int MEDIUM_CONFIDENCE_N = 8;
  public static final double Z_95 = 1.96;

  private DelayStatistics() {}

  public static DelaySummary summarize(int[] delays) {
    if (delays == null || delays.length == 0) {
      return DelaySummary.empty();
    }
    int n = delays.length;
    int[] sorted = Arrays.copyOf(delays, n);
    Arrays.sort(sorted);

    double mean = mean(sorted);
    double std = sampleStdDev(sorted, mean);
    double p50 = percentileNearestRank(sorted, 0.50);
    double p90 = percentileNearestRank(sorted, 0.90);
    double p95 = percentileNearestRank(sorted, 0.95);
    int onTimeCount = 0;
    for (int delay : sorted) {
      if (delay <= ON_TIME_THRESHOLD_SECONDS) {
        onTimeCount++;
      }
    }
    double onTimeRate = onTimeCount / (double) n;
    ConfidenceInterval meanCi = meanConfidenceInterval(mean, std, n);
    ConfidenceInterval wilson = WilsonScore.interval(onTimeCount, n, Z_95);
    return new DelaySummary(
        n, mean, std, p50, p90, p95, onTimeRate, meanCi, wilson, tierFor(n));
  }

  public static ConfidenceTier tierFor(int n) {
    if (n >= HIGH_CONFIDENCE_N) {
      return ConfidenceTier.HIGH;
    }
    if (n >= MEDIUM_CONFIDENCE_N) {
      return ConfidenceTier.MEDIUM;
    }
    if (n > 0) {
      return ConfidenceTier.LOW;
    }
    return ConfidenceTier.TIMETABLE;
  }

  static double mean(int[] values) {
    double sum = 0;
    for (int value : values) {
      sum += value;
    }
    return sum / values.length;
  }

  /**
   * Sample standard deviation with Bessel's correction: divide by n-1, not n.
   * A single observation has no sample spread, so the result is 0.
   */
  static double sampleStdDev(int[] values, double mean) {
    int n = values.length;
    if (n < 2) {
      return 0;
    }
    double sumSq = 0;
    for (int value : values) {
      double d = value - mean;
      sumSq += d * d;
    }
    return Math.sqrt(sumSq / (n - 1));
  }

  /**
   * Nearest-rank percentile on an already sorted array. p is in (0, 1].
   * For n = 5 and p = 0.50 the rank is ceil(2.5) = 3, so the median is the
   * middle value.
   */
  static double percentileNearestRank(int[] sorted, double p) {
    int n = sorted.length;
    int rank = (int) Math.ceil(p * n);
    if (rank < 1) {
      rank = 1;
    }
    if (rank > n) {
      rank = n;
    }
    return sorted[rank - 1];
  }

  /**
   * 95% CI for the mean. Uses the Student-t critical value when n &lt; 30
   * (small-sample, s estimated from the same data) and the normal z = 1.96
   * when n &gt;= 30.
   */
  static ConfidenceInterval meanConfidenceInterval(double mean, double std, int n) {
    if (n < 2) {
      return new ConfidenceInterval(mean, mean);
    }
    double critical = n >= HIGH_CONFIDENCE_N ? Z_95 : StudentT.critical95(n - 1);
    double margin = critical * std / Math.sqrt(n);
    return new ConfidenceInterval(mean - margin, mean + margin);
  }
}
