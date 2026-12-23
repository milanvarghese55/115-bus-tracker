package ie.maynooth.transit.ingest;

/**
 * Dedup keys. The same feed snapshot always produces the same keys, so a
 * second poll hits the unique constraint and is counted as a duplicate.
 */
public final class ObservationKeys {

  private ObservationKeys() {}

  public static String delay(
      String source, String snapshotId, String tripId, String stopId, Integer sequence) {
    return source
        + "|"
        + snapshotId
        + "|"
        + tripId
        + "|"
        + nullToEmpty(stopId)
        + "|"
        + (sequence == null ? "" : sequence);
  }

  public static String vehicle(String source, String snapshotId, String vehicleId) {
    return source + "|" + snapshotId + "|" + vehicleId;
  }

  public static String demoDelay(String serviceDate, String tripId, String stopId, int sequence) {
    return "DEMO|" + serviceDate + "|" + tripId + "|" + stopId + "|" + sequence;
  }

  private static String nullToEmpty(String value) {
    return value == null ? "" : value;
  }
}
