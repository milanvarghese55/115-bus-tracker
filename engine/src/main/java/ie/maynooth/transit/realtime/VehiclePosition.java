package ie.maynooth.transit.realtime;

public record VehiclePosition(
    String id,
    String tripId,
    String routeId,
    double latitude,
    double longitude,
    Double bearing,
    String label,
    Long timestamp) {}
