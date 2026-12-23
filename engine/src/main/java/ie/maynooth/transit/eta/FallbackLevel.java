package ie.maynooth.transit.eta;

/** Where the delay sample came from after hierarchical fallback. */
public enum FallbackLevel {
  STOP_HOUR,
  STOP_DAY_TYPE,
  ROUTE_DIRECTION,
  TIMETABLE
}
