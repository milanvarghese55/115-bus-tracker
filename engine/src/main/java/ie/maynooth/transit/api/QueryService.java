package ie.maynooth.transit.api;

import ie.maynooth.transit.api.dto.BoardDto;
import ie.maynooth.transit.api.dto.DistributionDto;
import ie.maynooth.transit.api.dto.EngineStatusDto;
import ie.maynooth.transit.api.dto.EtaDto;
import ie.maynooth.transit.api.dto.ReliabilityDto;
import ie.maynooth.transit.cache.EngineCache;
import ie.maynooth.transit.config.EngineProperties;
import ie.maynooth.transit.eta.EtaEstimate;
import ie.maynooth.transit.eta.FallbackLevel;
import ie.maynooth.transit.eta.ProbabilisticEtaEngine;
import ie.maynooth.transit.gtfs.GtfsCatalog;
import ie.maynooth.transit.gtfs.GtfsTime;
import ie.maynooth.transit.gtfs.ServiceCalendar;
import ie.maynooth.transit.ingest.CatalogHolder;
import ie.maynooth.transit.persist.TransitRepository;
import ie.maynooth.transit.stats.DelayStatistics;
import ie.maynooth.transit.stats.DelaySummary;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Service;

@Service
public class QueryService {

  private final TransitRepository repository;
  private final EngineCache cache;
  private final EngineProperties properties;
  private final CatalogHolder catalogHolder;

  public QueryService(
      TransitRepository repository,
      EngineCache cache,
      EngineProperties properties,
      CatalogHolder catalogHolder) {
    this.repository = repository;
    this.cache = cache;
    this.properties = properties;
    this.catalogHolder = catalogHolder;
  }

  public EngineStatusDto status() {
    Optional<Instant> last = repository.lastIngestFinishedAt();
    Long freshness = last.map(instant -> Duration.between(instant, Instant.now()).getSeconds()).orElse(null);
    String mode = properties.modeLabel();
    return new EngineStatusDto(
        mode,
        properties.liveMode() ? "LIVE" : "SIMULATED",
        last.map(Instant::toString).orElse(null),
        freshness,
        repository.countDelays(),
        repository.countVehicles(),
        cache.redisReachable(),
        cache.hitCount(),
        cache.missCount(),
        cache.fallbackCount(),
        repository.meta("cache_version"));
  }

  public DistributionDto distribution(
      String routeId, String stopId, int directionId, Integer hourOfWeek, String dayType) {
    String resolvedRoute = resolveRoute(routeId);
    requireStop(stopId);
    int hour = hourOfWeek == null ? currentHourOfWeek() : hourOfWeek;
    String day = dayType == null ? currentDayType() : dayType;
    String key = "dist:" + resolvedRoute + ":" + stopId + ":" + directionId + ":" + hour + ":" + day;
    Optional<DistributionDto> cached = cache.get(key, DistributionDto.class);
    if (cached.isPresent()) {
      return cached.get();
    }
    Sample sample = sample(resolvedRoute, stopId, directionId, hour, day);
    DelaySummary summary = DelayStatistics.summarize(sample.delays());
    DistributionDto dto =
        new DistributionDto(
            properties.modeLabel(),
            properties.liveMode() ? "LIVE" : "SIMULATED",
            resolvedRoute,
            stopId,
            directionId,
            hour,
            day,
            summary.n(),
            summary.meanSeconds(),
            summary.sampleStdDevSeconds(),
            summary.p50Seconds(),
            summary.p90Seconds(),
            summary.p95Seconds(),
            summary.onTimeRate(),
            summary.meanCi95(),
            summary.onTimeWilsonCi95(),
            summary.confidence(),
            sample.level());
    cache.put(key, dto, Duration.ofSeconds(properties.getCache().getDistributionTtlSeconds()));
    return dto;
  }

  public ReliabilityDto reliability(String routeId, int directionId) {
    String resolvedRoute = resolveRoute(routeId);
    String key = "rel:" + resolvedRoute + ":" + directionId;
    Optional<ReliabilityDto> cached = cache.get(key, ReliabilityDto.class);
    if (cached.isPresent()) {
      return cached.get();
    }
    List<ReliabilityDto.ReliabilityRowDto> rows = new ArrayList<>();
    for (TransitRepository.ReliabilityRow row : repository.reliabilityByStopHour(resolvedRoute, directionId)) {
      String name =
          repository.findStop(row.stopId()).map(TransitRepository.StopRow::name).orElse(row.stopId());
      rows.add(
          new ReliabilityDto.ReliabilityRowDto(
              row.stopId(), name, row.hourOfWeek(), row.n(), row.meanDelay(), row.p50(), row.p90()));
    }
    ReliabilityDto dto =
        new ReliabilityDto(
            properties.modeLabel(),
            properties.liveMode() ? "LIVE" : "SIMULATED",
            resolvedRoute,
            directionId,
            rows);
    cache.put(key, dto, Duration.ofSeconds(properties.getCache().getReliabilityTtlSeconds()));
    return dto;
  }

  public EtaDto eta(String tripId, String stopId, String destinationStopId, String serviceDate) {
    TransitRepository.TripRow trip =
        repository.findTrip(tripId).orElseThrow(() -> new NotFoundException("Unknown trip"));
    requireStop(stopId);
    String dest = destinationStopId == null || destinationStopId.isBlank() ? stopId : destinationStopId;
    requireStop(dest);
    String date = serviceDate == null || serviceDate.isBlank() ? today() : serviceDate;
    String key = "eta:" + tripId + ":" + stopId + ":" + dest + ":" + date;
    Optional<EtaDto> cached = cache.get(key, EtaDto.class);
    if (cached.isPresent()) {
      return cached.get();
    }
    TransitRepository.StopTimeRow destTime =
        repository.stopTimesForTrip(tripId).stream()
            .filter(row -> row.stopId().equals(dest))
            .findFirst()
            .orElseThrow(() -> new NotFoundException("Destination is not on this trip"));
    ZoneId zone = ZoneId.of(properties.getTimezone());
    Instant scheduled =
        GtfsTime.toZonedDateTime(date, destTime.arrivalTime(), zone).toInstant();
    int hour = currentHourOfWeek();
    String day = currentDayType();
    Sample boarding = sample(trip.routeId(), stopId, trip.directionId(), hour, day);
    Sample destination = sample(trip.routeId(), dest, trip.directionId(), hour, day);
    Integer live = repository.latestLiveDelay(tripId, stopId).orElse(null);
    EtaEstimate estimate =
        ProbabilisticEtaEngine.estimate(
            scheduled,
            live,
            DelayStatistics.summarize(boarding.delays()),
            DelayStatistics.summarize(destination.delays()),
            destination.level());
    EtaDto dto =
        new EtaDto(
            properties.modeLabel(),
            properties.liveMode() ? "LIVE" : "SIMULATED",
            tripId,
            stopId,
            dest,
            trip.directionId(),
            estimate.scheduledArrival(),
            estimate.etaP50(),
            estimate.etaP90(),
            estimate.etaP95(),
            estimate.predictedDelayP50Seconds(),
            estimate.predictedDelayP90Seconds(),
            estimate.predictedDelayP95Seconds(),
            estimate.liveDelaySeconds(),
            estimate.fallbackLevel(),
            estimate.confidence(),
            estimate.destinationDistribution().n());
    cache.put(key, dto, Duration.ofSeconds(properties.getCache().getEtaTtlSeconds()));
    return dto;
  }

  public BoardDto board(String stopId, int directionId) {
    TransitRepository.StopRow stop = requireStop(stopId);
    String key = "board:" + stopId + ":" + directionId;
    Optional<BoardDto> cached = cache.get(key, BoardDto.class);
    if (cached.isPresent()) {
      return cached.get();
    }
    String defaultRoute = resolveRoute("115");
    DistributionDto dist = distribution(defaultRoute, stopId, directionId, null, null);
    ZoneId zone = ZoneId.of(properties.getTimezone());
    ZonedDateTime now = ZonedDateTime.now(zone);
    List<BoardDto.BoardRowDto> rows = new ArrayList<>();
    GtfsCatalog catalog = catalogHolder.get();
    for (int dayOffset = 0; dayOffset <= 1; dayOffset++) {
      LocalDate date = now.toLocalDate().plusDays(dayOffset);
      String ymd = GtfsTime.formatDate(date);
      for (TransitRepository.BoardCall call : repository.upcomingCalls(stopId, directionId)) {
        if (catalog != null && !catalog.calendar().runsOn(call.serviceId(), ymd)) {
          continue;
        }
        ZonedDateTime scheduled = GtfsTime.toZonedDateTime(ymd, call.departureTime(), zone);
        if (scheduled.isBefore(now.minusMinutes(2)) || scheduled.isAfter(now.plusHours(20))) {
          continue;
        }
        Sample destination = sample(call.routeId(), stopId, directionId, currentHourOfWeek(), currentDayType());
        Integer live = repository.latestLiveDelay(call.tripId(), stopId).orElse(null);
        EtaEstimate estimate =
            ProbabilisticEtaEngine.estimate(
                scheduled.toInstant(),
                live,
                DelayStatistics.summarize(destination.delays()),
                DelayStatistics.summarize(destination.delays()),
                destination.level());
        rows.add(
            new BoardDto.BoardRowDto(
                call.tripId(),
                call.routeShortName(),
                call.headsign(),
                scheduled.toInstant().toString(),
                estimate.etaP50(),
                estimate.etaP90(),
                estimate.etaP95(),
                live,
                estimate.confidence(),
                estimate.fallbackLevel()));
      }
    }
    rows.sort(Comparator.comparing(BoardDto.BoardRowDto::etaP50));
    if (rows.size() > 24) {
      rows = new ArrayList<>(rows.subList(0, 24));
    }
    BoardDto dto =
        new BoardDto(
            properties.modeLabel(),
            properties.liveMode() ? "LIVE" : "SIMULATED",
            stopId,
            displayName(stop.name()),
            directionId,
            new BoardDto.DistributionSummary(
                dist.n(),
                dist.meanSeconds(),
                dist.p50Seconds(),
                dist.p90Seconds(),
                dist.p95Seconds(),
                dist.onTimeRate(),
                dist.onTimeWilsonCi95(),
                dist.confidence(),
                dist.fallbackLevel()),
            rows);
    cache.put(key, dto, Duration.ofSeconds(properties.getCache().getBoardTtlSeconds()));
    return dto;
  }

  Sample sample(String routeId, String stopId, int directionId, int hourOfWeek, String dayType) {
    int[] hour = repository.delaysForStopHour(routeId, stopId, directionId, hourOfWeek);
    if (hour.length >= DelayStatistics.MEDIUM_CONFIDENCE_N) {
      return new Sample(hour, FallbackLevel.STOP_HOUR);
    }
    int[] day = repository.delaysForStopDayType(routeId, stopId, directionId, dayType);
    if (day.length >= DelayStatistics.MEDIUM_CONFIDENCE_N) {
      return new Sample(day, FallbackLevel.STOP_DAY_TYPE);
    }
    int[] route = repository.delaysForRouteDirection(routeId, directionId);
    if (route.length >= DelayStatistics.MEDIUM_CONFIDENCE_N) {
      return new Sample(route, FallbackLevel.ROUTE_DIRECTION);
    }
    if (hour.length > 0) {
      return new Sample(hour, FallbackLevel.STOP_HOUR);
    }
    if (day.length > 0) {
      return new Sample(day, FallbackLevel.STOP_DAY_TYPE);
    }
    if (route.length > 0) {
      return new Sample(route, FallbackLevel.ROUTE_DIRECTION);
    }
    return new Sample(new int[0], FallbackLevel.TIMETABLE);
  }

  private String resolveRoute(String routeId) {
    if (routeId == null || routeId.isBlank() || "115".equals(routeId)) {
      return repository.routeIdForShortName("115").orElse("2_115_c_a");
    }
    if (repository.findRoute(routeId).isPresent()) {
      return routeId;
    }
    return repository
        .routeIdForShortName(routeId)
        .orElseThrow(() -> new NotFoundException("Unknown route"));
  }

  private TransitRepository.StopRow requireStop(String stopId) {
    return repository.findStop(stopId).orElseThrow(() -> new NotFoundException("Unknown stop"));
  }

  private int currentHourOfWeek() {
    ZonedDateTime now = ZonedDateTime.now(ZoneId.of(properties.getTimezone()));
    return ServiceCalendar.hourOfWeek(now.getDayOfWeek(), now.getHour());
  }

  private String currentDayType() {
    ZonedDateTime now = ZonedDateTime.now(ZoneId.of(properties.getTimezone()));
    return ServiceCalendar.dayType(now.getDayOfWeek());
  }

  private String today() {
    return GtfsTime.formatDate(LocalDate.now(ZoneId.of(properties.getTimezone())));
  }

  static String displayName(String name) {
    return switch (name) {
      case "Enfield" -> "Enfield (Street Side Cafe)";
      case "Enfield Stn" -> "Enfield Station";
      case "S O'Casey Br" -> "S. O'Casey Bridge";
      case "Mullingar Stn" -> "Mullingar Station";
      default -> name;
    };
  }

  record Sample(int[] delays, FallbackLevel level) {}
}
