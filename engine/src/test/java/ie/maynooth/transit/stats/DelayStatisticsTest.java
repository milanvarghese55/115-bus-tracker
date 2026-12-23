package ie.maynooth.transit.stats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class DelayStatisticsTest {

  /**
   * Hand calculation for delays {0, 30, 60, 90, 240}:
   * n = 5
   * mean = 420 / 5 = 84
   * squared deviations: 7056, 2916, 576, 36, 24336; sum = 34920
   * sample variance = 34920 / 4 = 8730
   * s = sqrt(8730) ≈ 93.43447
   * nearest-rank p50: ceil(0.50*5)=3 → 60
   * p90: ceil(4.5)=5 → 240
   * p95: ceil(4.75)=5 → 240
   * on time (<=120): 4 of 5 = 0.8
   * n < 30 so t_4 = 2.776, margin = 2.776 * s / sqrt(5)
   */
  @Test
  void matchesHandComputedReferenceSample() {
    int[] delays = {0, 30, 60, 90, 240};
    DelaySummary summary = DelayStatistics.summarize(delays);

    assertEquals(5, summary.n());
    assertEquals(84.0, summary.meanSeconds(), 1e-9);
    assertEquals(Math.sqrt(8730), summary.sampleStdDevSeconds(), 1e-9);
    assertEquals(60.0, summary.p50Seconds(), 1e-9);
    assertEquals(240.0, summary.p90Seconds(), 1e-9);
    assertEquals(240.0, summary.p95Seconds(), 1e-9);
    assertEquals(0.8, summary.onTimeRate(), 1e-9);
    assertEquals(ConfidenceTier.LOW, summary.confidence());

    double margin = 2.776 * Math.sqrt(8730) / Math.sqrt(5);
    assertEquals(84.0 - margin, summary.meanCi95().low(), 1e-6);
    assertEquals(84.0 + margin, summary.meanCi95().high(), 1e-6);

    ConfidenceInterval wilson = WilsonScore.interval(4, 5, 1.96);
    assertEquals(wilson.low(), summary.onTimeWilsonCi95().low(), 1e-9);
    assertEquals(wilson.high(), summary.onTimeWilsonCi95().high(), 1e-9);
    assertTrue(wilson.low() > 0.3 && wilson.high() < 1.0);
  }

  @Test
  void emptySampleFallsBackToTimetableTier() {
    DelaySummary summary = DelayStatistics.summarize(new int[0]);
    assertEquals(0, summary.n());
    assertEquals(ConfidenceTier.TIMETABLE, summary.confidence());
  }

  @Test
  void largeSampleUsesNormalCriticalValue() {
    int[] delays = new int[30];
    for (int i = 0; i < 30; i++) {
      delays[i] = 60;
    }
    DelaySummary summary = DelayStatistics.summarize(delays);
    assertEquals(ConfidenceTier.HIGH, summary.confidence());
    assertEquals(60.0, summary.meanSeconds(), 1e-9);
    assertEquals(0.0, summary.sampleStdDevSeconds(), 1e-9);
    assertEquals(60.0, summary.meanCi95().low(), 1e-9);
    assertEquals(60.0, summary.meanCi95().high(), 1e-9);
  }
}
