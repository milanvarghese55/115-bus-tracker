package ie.maynooth.transit.eta;

import static org.junit.jupiter.api.Assertions.assertEquals;

import ie.maynooth.transit.stats.DelayStatistics;
import ie.maynooth.transit.stats.DelaySummary;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class ProbabilisticEtaEngineTest {

  @Test
  void usesHistoricalPercentilesWhenNoLiveDelay() {
    DelaySummary dest = DelayStatistics.summarize(new int[] {0, 60, 120, 180, 300, 360, 420, 480});
    Instant scheduled = Instant.parse("2026-12-23T08:00:00Z");
    EtaEstimate eta =
        ProbabilisticEtaEngine.estimate(
            scheduled, null, DelaySummary.empty(), dest, FallbackLevel.STOP_HOUR);
    assertEquals(scheduled.plusSeconds(Math.round(dest.p50Seconds())).toString(), eta.etaP50());
    assertEquals(FallbackLevel.STOP_HOUR, eta.fallbackLevel());
  }

  @Test
  void liveDelayCannotShrinkBelowObservedLateness() {
    DelaySummary boarding = DelayStatistics.summarize(new int[] {120, 120, 120, 120, 120, 120, 120, 120});
    DelaySummary dest = DelayStatistics.summarize(new int[] {60, 60, 60, 60, 60, 60, 60, 60});
    Instant scheduled = Instant.parse("2026-12-23T08:00:00Z");
    EtaEstimate eta =
        ProbabilisticEtaEngine.estimate(scheduled, 300, boarding, dest, FallbackLevel.STOP_HOUR);
    assertEquals(300, eta.predictedDelayP50Seconds());
  }

  @Test
  void emptyHistoryFallsBackToTimetable() {
    Instant scheduled = Instant.parse("2026-12-23T08:00:00Z");
    EtaEstimate eta =
        ProbabilisticEtaEngine.estimate(
            scheduled, null, DelaySummary.empty(), DelaySummary.empty(), FallbackLevel.TIMETABLE);
    assertEquals(scheduled.toString(), eta.etaP50());
    assertEquals(FallbackLevel.TIMETABLE, eta.fallbackLevel());
  }
}
