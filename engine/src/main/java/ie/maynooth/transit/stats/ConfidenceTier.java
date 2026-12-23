package ie.maynooth.transit.stats;

/**
 * How much we trust a delay sample. Small n is flagged instead of being shown
 * with false precision.
 */
public enum ConfidenceTier {
  HIGH,
  MEDIUM,
  LOW,
  TIMETABLE
}
