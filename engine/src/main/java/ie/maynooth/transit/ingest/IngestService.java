package ie.maynooth.transit.ingest;

import ie.maynooth.transit.config.EngineProperties;
import ie.maynooth.transit.gtfs.GtfsCatalog;
import ie.maynooth.transit.gtfs.ServiceCalendar;
import ie.maynooth.transit.persist.DelayObservation;
import ie.maynooth.transit.persist.TransitRepository;
import ie.maynooth.transit.persist.VehicleObservation;
import ie.maynooth.transit.realtime.FeedMessage;
import ie.maynooth.transit.realtime.GtfsRtParser;
import ie.maynooth.transit.realtime.StopTimeUpdate;
import ie.maynooth.transit.realtime.TripUpdate;
import ie.maynooth.transit.realtime.VehiclePosition;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class IngestService {

  private final TransitRepository repository;
  private final CatalogHolder catalogHolder;
  private final EngineProperties properties;
  private final GtfsRtParser parser = new GtfsRtParser();

  public IngestService(
      TransitRepository repository, CatalogHolder catalogHolder, EngineProperties properties) {
    this.repository = repository;
    this.catalogHolder = catalogHolder;
    this.properties = properties;
  }

  @Transactional
  public IngestResult ingestTripUpdates(String json, String source) {
    return ingest(json, source, "TRIP_UPDATES", true);
  }

  @Transactional
  public IngestResult ingestVehicles(String json, String source) {
    return ingest(json, source, "VEHICLES", false);
  }

  private IngestResult ingest(String json, String source, String feedKind, boolean delays) {
    String hash = Hashing.sha256(json);
    Optional<Long> existing = repository.findRunId(feedKind, hash);
    if (existing.isPresent()) {
      return new IngestResult(feedKind, hash, 0, 0, true);
    }
    FeedMessage feed;
    try {
      feed = parser.parse(json);
    } catch (Exception ex) {
      throw new IllegalArgumentException("Could not parse GTFS-RT JSON", ex);
    }
    Instant now = Instant.now();
    long runId =
        repository.insertRun(now, source, feedKind, feed.timestamp(), hash);
    String snapshotId = feed.timestamp() == null ? hash : String.valueOf(feed.timestamp());
    int inserted = 0;
    int duplicates = 0;
    if (delays) {
      for (TripUpdate update : feed.tripUpdates()) {
        int[] counts = persistTripUpdate(runId, source, snapshotId, update, now);
        inserted += counts[0];
        duplicates += counts[1];
      }
    } else {
      for (VehiclePosition vehicle : feed.vehicles()) {
        if (!keepVehicle(vehicle)) {
          continue;
        }
        Instant observed =
            vehicle.timestamp() == null ? now : Instant.ofEpochSecond(vehicle.timestamp());
        boolean wrote =
            repository.insertVehicle(
                runId,
                new VehicleObservation(
                    ObservationKeys.vehicle(source, snapshotId, vehicle.id()),
                    source,
                    vehicle.id(),
                    vehicle.tripId(),
                    vehicle.routeId(),
                    vehicle.latitude(),
                    vehicle.longitude(),
                    vehicle.bearing(),
                    observed));
        if (wrote) {
          inserted++;
        } else {
          duplicates++;
        }
      }
    }
    repository.finishRun(runId, Instant.now(), inserted, duplicates);
    if (inserted > 0) {
      repository.bumpCacheVersion();
    }
    return new IngestResult(feedKind, hash, inserted, duplicates, false);
  }

  private int[] persistTripUpdate(
      long runId, String source, String snapshotId, TripUpdate update, Instant now) {
    GtfsCatalog catalog = catalogHolder.get();
    if (catalog == null) {
      return new int[] {0, 0};
    }
    GtfsCatalog.Trip trip = catalog.trips().get(update.tripId());
    if (trip == null) {
      return new int[] {0, 0};
    }
    int inserted = 0;
    int duplicates = 0;
    ZoneId zone = ZoneId.of(properties.getTimezone());
    ZonedDateTime local = now.atZone(zone);
    int hourOfWeek = ServiceCalendar.hourOfWeek(local.getDayOfWeek(), local.getHour());
    String dayType = ServiceCalendar.dayType(local.getDayOfWeek());

    if (update.cancelled() && update.stopTimeUpdates().isEmpty()) {
      for (GtfsCatalog.StopTime stopTime : catalog.stopTimes(trip.tripId())) {
        boolean wrote =
            repository.insertDelay(
                runId,
                cancelledObservation(
                    source,
                    snapshotId,
                    trip,
                    stopTime,
                    now,
                    hourOfWeek,
                    dayType));
        if (wrote) {
          inserted++;
        } else {
          duplicates++;
        }
      }
      return new int[] {inserted, duplicates};
    }

    Integer carriedDelay = null;
    for (GtfsCatalog.StopTime stopTime : catalog.stopTimes(trip.tripId())) {
      StopTimeUpdate match = matchUpdate(update, stopTime);
      boolean skipped = match != null && match.skipped();
      Integer delay = match == null ? null : match.delaySeconds();
      if (delay != null) {
        carriedDelay = delay;
      } else if (!skipped && carriedDelay != null) {
        delay = carriedDelay;
      }
      if (delay == null && !skipped && !update.cancelled()) {
        continue;
      }
      int delaySeconds = delay == null ? 0 : delay;
      boolean wrote =
          repository.insertDelay(
              runId,
              new DelayObservation(
                  ObservationKeys.delay(
                      source, snapshotId, trip.tripId(), stopTime.stopId(), stopTime.stopSequence()),
                  source,
                  trip.tripId(),
                  trip.routeId(),
                  stopTime.stopId(),
                  trip.directionId(),
                  stopTime.stopSequence(),
                  delaySeconds,
                  null,
                  now,
                  hourOfWeek,
                  dayType,
                  update.cancelled(),
                  skipped));
      if (wrote) {
        inserted++;
      } else {
        duplicates++;
      }
    }
    return new int[] {inserted, duplicates};
  }

  private DelayObservation cancelledObservation(
      String source,
      String snapshotId,
      GtfsCatalog.Trip trip,
      GtfsCatalog.StopTime stopTime,
      Instant now,
      int hourOfWeek,
      String dayType) {
    return new DelayObservation(
        ObservationKeys.delay(
            source, snapshotId, trip.tripId(), stopTime.stopId(), stopTime.stopSequence()),
        source,
        trip.tripId(),
        trip.routeId(),
        stopTime.stopId(),
        trip.directionId(),
        stopTime.stopSequence(),
        0,
        null,
        now,
        hourOfWeek,
        dayType,
        true,
        false);
  }

  private static StopTimeUpdate matchUpdate(TripUpdate update, GtfsCatalog.StopTime stopTime) {
    for (StopTimeUpdate candidate : update.stopTimeUpdates()) {
      if (candidate.stopSequence() != null && candidate.stopSequence() == stopTime.stopSequence()) {
        return candidate;
      }
      if (candidate.stopId() != null && candidate.stopId().equals(stopTime.stopId())) {
        return candidate;
      }
    }
    return null;
  }

  private boolean keepVehicle(VehiclePosition vehicle) {
    GtfsCatalog catalog = catalogHolder.get();
    if (catalog == null) {
      return false;
    }
    if (vehicle.tripId() != null && catalog.knowsTrip(vehicle.tripId())) {
      return true;
    }
    return catalog.knowsRoute(vehicle.routeId());
  }
}
