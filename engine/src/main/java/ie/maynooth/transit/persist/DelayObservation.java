package ie.maynooth.transit.persist;

import java.time.Instant;

public record DelayObservation(
    String observationKey,
    String source,
    String tripId,
    String routeId,
    String stopId,
    int directionId,
    Integer stopSequence,
    int delaySeconds,
    Instant scheduledAt,
    Instant observedAt,
    int hourOfWeek,
    String dayType,
    boolean cancelled,
    boolean skipped) {}
