package ie.maynooth.transit.stats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class WilsonScoreTest {

  @Test
  void intervalStaysInsideUnitRange() {
    ConfidenceInterval ci = WilsonScore.interval(0, 10, 1.96);
    assertEquals(0.0, ci.low(), 1e-12);
    assertTrue(ci.high() < 0.35);
  }

  @Test
  void fiftyPercentOfOneHundredIsNearTheNormalInterval() {
    ConfidenceInterval ci = WilsonScore.interval(50, 100, 1.96);
    assertTrue(ci.low() > 0.40 && ci.low() < 0.42);
    assertTrue(ci.high() > 0.58 && ci.high() < 0.60);
  }
}
