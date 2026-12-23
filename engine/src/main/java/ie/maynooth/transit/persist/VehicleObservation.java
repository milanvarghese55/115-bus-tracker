package ie.maynooth.transit.persist;

import java.time.Instant;

public record VehicleObservation(
    String observationKey,
    String source,
    String vehicleId,
    String tripId,
    String routeId,
    double latitude,
    double longitude,
    Double bearing,
    Instant observedAt) {}
