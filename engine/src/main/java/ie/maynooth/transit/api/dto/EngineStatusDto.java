package ie.maynooth.transit.api.dto;

public record EngineStatusDto(
    String mode,
    String dataLabel,
    String lastIngestAt,
    Long freshnessSeconds,
    int observationCount,
    int vehicleCount,
    boolean redisReachable,
    double cacheHits,
    double cacheMisses,
    double cacheFallbacks,
    String cacheVersion) {}
