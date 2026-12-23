package ie.maynooth.transit.ingest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import org.junit.jupiter.api.Test;

class ObservationKeysTest {

  @Test
  void sameSnapshotProducesTheSameKey() {
    String a = ObservationKeys.delay("LIVE", "1796803200", "trip-am", "8310B103381", 1);
    String b = ObservationKeys.delay("LIVE", "1796803200", "trip-am", "8310B103381", 1);
    assertEquals(a, b);
  }

  @Test
  void differentStopsAreDifferentKeys() {
    String a = ObservationKeys.delay("LIVE", "1", "trip-am", "8310B103381", 1);
    String b = ObservationKeys.delay("LIVE", "1", "trip-am", "8260B103421", 2);
    assertNotEquals(a, b);
  }
}
