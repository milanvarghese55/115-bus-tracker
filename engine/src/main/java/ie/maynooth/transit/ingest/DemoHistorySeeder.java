package ie.maynooth.transit.ingest;

import ie.maynooth.transit.config.EngineProperties;
import ie.maynooth.transit.gtfs.GtfsCatalog;
import ie.maynooth.transit.gtfs.GtfsTime;
import ie.maynooth.transit.gtfs.ServiceCalendar;
import ie.maynooth.transit.persist.DelayObservation;
import ie.maynooth.transit.persist.TransitRepository;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Builds a labelled SIMULATED history from the real route 115 timetable.
 * Delays are deterministic (seeded RNG) so a restart does not invent a new
 * past, and the unique observation keys keep a second seed from double-counting.
 */
@Service
public class DemoHistorySeeder {

  private static final Logger log = LoggerFactory.getLogger(DemoHistorySeeder.class);

  private final TransitRepository repository;
  private final EngineProperties properties;

  public DemoHistorySeeder(TransitRepository repository, EngineProperties properties) {
    this.repository = repository;
    this.properties = properties;
  }

  @Transactional
  public int seed(GtfsCatalog catalog) {
    if (repository.countDelays() > 0) {
      log.info("Delay observations already present ({}), skipping demo seed", repository.countDelays());
      return 0;
    }
    ZoneId zone = ZoneId.of(properties.getTimezone());
    LocalDate today = LocalDate.now(zone);
    Instant started = Instant.now();
    String hash = Hashing.sha256("DEMO_SEED|" + properties.getHistoryDays() + "|" + today);
    long runId = repository.insertRun(started, "DEMO", "DEMO_SEED", null, hash);

    int inserted = 0;
    List<DelayObservation> batch = new ArrayList<>();
    for (int daysAgo = properties.getHistoryDays(); daysAgo >= 1; daysAgo--) {
      LocalDate serviceDate = today.minusDays(daysAgo);
      String representative = representativeDate(catalog, serviceDate);
      String serviceDateKey = GtfsTime.formatDate(serviceDate);
      for (GtfsCatalog.Trip trip : catalog.trips().values()) {
        if (!catalog.calendar().runsOn(trip.serviceId(), representative)) {
          continue;
        }
        List<GtfsCatalog.StopTime> stopTimes = catalog.stopTimes(trip.tripId());
        if (stopTimes.isEmpty()) {
          continue;
        }
        Random tripRng = new Random(mix(serviceDateKey, trip.tripId()));
        boolean cancelled = tripRng.nextDouble() < 0.015;
        int lastSequence = stopTimes.get(stopTimes.size() - 1).stopSequence();
        int carried = 0;
        for (GtfsCatalog.StopTime stopTime : stopTimes) {
          ZonedDateTime scheduled =
              GtfsTime.toZonedDateTime(serviceDateKey, stopTime.departureTime(), zone);
          Random stopRng = new Random(mix(serviceDateKey + trip.tripId(), stopTime.stopId()));
          boolean skipped = !cancelled && stopRng.nextDouble() < 0.01;
          int delay = 0;
          if (!cancelled && !skipped) {
            delay = simulateDelay(stopRng, scheduled, stopTime.stopSequence(), lastSequence, carried);
            carried = delay;
          }
          batch.add(
              new DelayObservation(
                  ObservationKeys.demoDelay(
                      serviceDateKey, trip.tripId(), stopTime.stopId(), stopTime.stopSequence()),
                  "SIMULATED",
                  trip.tripId(),
                  trip.routeId(),
                  stopTime.stopId(),
                  trip.directionId(),
                  stopTime.stopSequence(),
                  delay,
                  scheduled.toInstant(),
                  scheduled.toInstant(),
                  ServiceCalendar.hourOfWeek(scheduled.getDayOfWeek(), scheduled.getHour()),
                  ServiceCalendar.dayType(scheduled.getDayOfWeek()),
                  cancelled,
                  skipped));
          if (batch.size() >= 500) {
            repository.insertDelays(runId, batch);
            inserted += batch.size();
            batch.clear();
          }
        }
      }
    }
    if (!batch.isEmpty()) {
      repository.insertDelays(runId, batch);
      inserted += batch.size();
    }
    repository.finishRun(runId, Instant.now(), inserted, 0);
    repository.bumpCacheVersion();
    repository.analyzeDelayObservations();
    log.info("Seeded {} SIMULATED delay observations over {} days", inserted, properties.getHistoryDays());
    return inserted;
  }

  /**
   * History days may fall before the bundled feed window. Map each date onto a
   * feed date with the same weekday so the real calendar still decides which
   * trips ran.
   */
  String representativeDate(GtfsCatalog catalog, LocalDate serviceDate) {
    DayOfWeek wanted = serviceDate.getDayOfWeek();
    LocalDate cursor = LocalDate.of(2026, 12, 9);
    for (int i = 0; i < 21; i++) {
      LocalDate candidate = cursor.plusDays(i);
      if (candidate.getDayOfWeek() == wanted) {
        String ymd = GtfsTime.formatDate(candidate);
        boolean any = false;
        for (GtfsCatalog.Trip trip : catalog.trips().values()) {
          if (catalog.calendar().runsOn(trip.serviceId(), ymd)) {
            any = true;
            break;
          }
        }
        if (any) {
          return ymd;
        }
      }
    }
    return GtfsTime.formatDate(serviceDate);
  }

  static int simulateDelay(
      Random rng, ZonedDateTime scheduled, int sequence, int lastSequence, int carried) {
    int hour = scheduled.getHour();
    double delay = rng.nextGaussian() * 35;
    if (hour >= 7 && hour <= 9) {
      delay += 80;
    } else if (hour >= 16 && hour <= 18) {
      delay += 65;
    }
    if (scheduled.getDayOfWeek() == DayOfWeek.FRIDAY) {
      delay += 20;
    } else if (scheduled.getDayOfWeek() == DayOfWeek.MONDAY) {
      delay += 15;
    } else if (scheduled.getDayOfWeek() == DayOfWeek.SATURDAY
        || scheduled.getDayOfWeek() == DayOfWeek.SUNDAY) {
      delay -= 15;
    }
    double progress = lastSequence <= 1 ? 0 : (sequence - 1) / (double) (lastSequence - 1);
    delay += progress * 40;
    delay = 0.55 * delay + 0.45 * carried;
    int rounded = (int) Math.round(delay);
    if (rounded < -180) {
      return -180;
    }
    if (rounded > 900) {
      return 900;
    }
    return rounded;
  }

  private static long mix(String a, String b) {
    return (a + "|" + b).hashCode() * 31L + 17;
  }
}
