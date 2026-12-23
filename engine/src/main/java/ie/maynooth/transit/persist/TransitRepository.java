package ie.maynooth.transit.persist;

import ie.maynooth.transit.gtfs.GtfsCatalog;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class TransitRepository {

  private final JdbcTemplate jdbc;

  public TransitRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public void upsertCatalog(GtfsCatalog catalog) {
    for (GtfsCatalog.Route route : catalog.routes().values()) {
      jdbc.update(
          """
          INSERT INTO route (route_id, short_name, long_name)
          VALUES (?, ?, ?)
          ON CONFLICT (route_id) DO UPDATE SET short_name = EXCLUDED.short_name, long_name = EXCLUDED.long_name
          """,
          route.routeId(),
          route.shortName(),
          route.longName());
    }
    for (GtfsCatalog.Stop stop : catalog.stops().values()) {
      jdbc.update(
          """
          INSERT INTO stop (stop_id, stop_code, name, lat, lon)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (stop_id) DO UPDATE SET stop_code = EXCLUDED.stop_code, name = EXCLUDED.name,
            lat = EXCLUDED.lat, lon = EXCLUDED.lon
          """,
          stop.stopId(),
          stop.code(),
          stop.name(),
          stop.lat(),
          stop.lon());
    }
    for (GtfsCatalog.Trip trip : catalog.trips().values()) {
      jdbc.update(
          """
          INSERT INTO trip (trip_id, route_id, service_id, headsign, direction_id)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (trip_id) DO UPDATE SET route_id = EXCLUDED.route_id, service_id = EXCLUDED.service_id,
            headsign = EXCLUDED.headsign, direction_id = EXCLUDED.direction_id
          """,
          trip.tripId(),
          trip.routeId(),
          trip.serviceId(),
          trip.headsign(),
          trip.directionId());
    }
    jdbc.update("DELETE FROM stop_time");
    List<Object[]> batch = new ArrayList<>();
    for (GtfsCatalog.Trip trip : catalog.trips().values()) {
      for (GtfsCatalog.StopTime stopTime : catalog.stopTimes(trip.tripId())) {
        batch.add(
            new Object[] {
              stopTime.tripId(),
              stopTime.stopId(),
              stopTime.stopSequence(),
              stopTime.arrivalTime(),
              stopTime.departureTime()
            });
        if (batch.size() >= 500) {
          insertStopTimes(batch);
          batch.clear();
        }
      }
    }
    if (!batch.isEmpty()) {
      insertStopTimes(batch);
    }
  }

  private void insertStopTimes(List<Object[]> batch) {
    jdbc.batchUpdate(
        """
        INSERT INTO stop_time (trip_id, stop_id, stop_sequence, arrival_time, departure_time)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (trip_id, stop_sequence) DO NOTHING
        """,
        batch);
  }

  public Optional<Long> findRunId(String feedKind, String snapshotHash) {
    List<Long> ids =
        jdbc.query(
            "SELECT id FROM ingest_run WHERE feed_kind = ? AND snapshot_hash = ?",
            (rs, rowNum) -> rs.getLong("id"),
            feedKind,
            snapshotHash);
    return ids.stream().findFirst();
  }

  public long insertRun(
      Instant startedAt, String mode, String feedKind, Long feedTimestamp, String snapshotHash) {
    return jdbc.queryForObject(
        """
        INSERT INTO ingest_run (started_at, mode, feed_kind, feed_timestamp, snapshot_hash)
        VALUES (?, ?, ?, ?, ?)
        RETURNING id
        """,
        Long.class,
        Timestamp.from(startedAt),
        mode,
        feedKind,
        feedTimestamp,
        snapshotHash);
  }

  public void finishRun(long runId, Instant finishedAt, int inserted, int duplicates) {
    jdbc.update(
        """
        UPDATE ingest_run
        SET finished_at = ?, inserted_count = ?, duplicate_count = ?
        WHERE id = ?
        """,
        Timestamp.from(finishedAt),
        inserted,
        duplicates,
        runId);
  }

  /** @return true if the row was inserted, false if the key already existed */
  public boolean insertDelay(long runId, DelayObservation observation) {
    int updated =
        jdbc.update(
            """
            INSERT INTO delay_observation (
              observation_key, ingest_run_id, source, trip_id, route_id, stop_id, direction_id,
              stop_sequence, delay_seconds, scheduled_at, observed_at, hour_of_week, day_type,
              cancelled, skipped)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (observation_key) DO NOTHING
            """,
            observation.observationKey(),
            runId,
            observation.source(),
            observation.tripId(),
            observation.routeId(),
            observation.stopId(),
            observation.directionId(),
            observation.stopSequence(),
            observation.delaySeconds(),
            observation.scheduledAt() == null ? null : Timestamp.from(observation.scheduledAt()),
            Timestamp.from(observation.observedAt()),
            observation.hourOfWeek(),
            observation.dayType(),
            observation.cancelled(),
            observation.skipped());
    return updated > 0;
  }

  public void insertDelays(long runId, List<DelayObservation> observations) {
    jdbc.batchUpdate(
        """
        INSERT INTO delay_observation (
          observation_key, ingest_run_id, source, trip_id, route_id, stop_id, direction_id,
          stop_sequence, delay_seconds, scheduled_at, observed_at, hour_of_week, day_type,
          cancelled, skipped)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (observation_key) DO NOTHING
        """,
        observations,
        500,
        (ps, observation) -> {
          ps.setString(1, observation.observationKey());
          ps.setLong(2, runId);
          ps.setString(3, observation.source());
          ps.setString(4, observation.tripId());
          ps.setString(5, observation.routeId());
          ps.setString(6, observation.stopId());
          ps.setInt(7, observation.directionId());
          if (observation.stopSequence() == null) {
            ps.setObject(8, null);
          } else {
            ps.setInt(8, observation.stopSequence());
          }
          ps.setInt(9, observation.delaySeconds());
          if (observation.scheduledAt() == null) {
            ps.setTimestamp(10, null);
          } else {
            ps.setTimestamp(10, Timestamp.from(observation.scheduledAt()));
          }
          ps.setTimestamp(11, Timestamp.from(observation.observedAt()));
          ps.setInt(12, observation.hourOfWeek());
          ps.setString(13, observation.dayType());
          ps.setBoolean(14, observation.cancelled());
          ps.setBoolean(15, observation.skipped());
        });
  }

  public boolean insertVehicle(long runId, VehicleObservation observation) {
    int updated =
        jdbc.update(
            """
            INSERT INTO vehicle_observation (
              observation_key, ingest_run_id, source, vehicle_id, trip_id, route_id,
              latitude, longitude, bearing, observed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (observation_key) DO NOTHING
            """,
            observation.observationKey(),
            runId,
            observation.source(),
            observation.vehicleId(),
            observation.tripId(),
            observation.routeId(),
            observation.latitude(),
            observation.longitude(),
            observation.bearing(),
            Timestamp.from(observation.observedAt()));
    return updated > 0;
  }

  public int countDelays() {
    Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM delay_observation", Integer.class);
    return count == null ? 0 : count;
  }

  public int countVehicles() {
    Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM vehicle_observation", Integer.class);
    return count == null ? 0 : count;
  }

  public Optional<Instant> lastIngestFinishedAt() {
    List<Timestamp> rows =
        jdbc.query(
            "SELECT MAX(finished_at) AS finished_at FROM ingest_run WHERE finished_at IS NOT NULL",
            (rs, rowNum) -> rs.getTimestamp("finished_at"));
    if (rows.isEmpty() || rows.get(0) == null) {
      return Optional.empty();
    }
    return Optional.of(rows.get(0).toInstant());
  }

  public String meta(String key) {
    List<String> values =
        jdbc.query(
            "SELECT meta_value FROM engine_meta WHERE meta_key = ?",
            (rs, rowNum) -> rs.getString("meta_value"),
            key);
    return values.isEmpty() ? null : values.get(0);
  }

  public void putMeta(String key, String value) {
    jdbc.update(
        """
        INSERT INTO engine_meta (meta_key, meta_value) VALUES (?, ?)
        ON CONFLICT (meta_key) DO UPDATE SET meta_value = EXCLUDED.meta_value
        """,
        key,
        value);
  }

  public long bumpCacheVersion() {
    jdbc.update(
        """
        UPDATE engine_meta
        SET meta_value = (CAST(meta_value AS INTEGER) + 1)::TEXT
        WHERE meta_key = 'cache_version'
        """);
    String version = meta("cache_version");
    return version == null ? 1 : Long.parseLong(version);
  }

  public int[] delaysForStopHour(String routeId, String stopId, int directionId, int hourOfWeek) {
    return delays(
        """
        SELECT delay_seconds FROM delay_observation
        WHERE route_id = ? AND stop_id = ? AND direction_id = ? AND hour_of_week = ?
          AND cancelled = FALSE AND skipped = FALSE
        """,
        routeId,
        stopId,
        directionId,
        hourOfWeek);
  }

  public int[] delaysForStopDayType(String routeId, String stopId, int directionId, String dayType) {
    return delays(
        """
        SELECT delay_seconds FROM delay_observation
        WHERE route_id = ? AND stop_id = ? AND direction_id = ? AND day_type = ?
          AND cancelled = FALSE AND skipped = FALSE
        """,
        routeId,
        stopId,
        directionId,
        dayType);
  }

  public int[] delaysForRouteDirection(String routeId, int directionId) {
    return delays(
        """
        SELECT delay_seconds FROM delay_observation
        WHERE route_id = ? AND direction_id = ?
          AND cancelled = FALSE AND skipped = FALSE
        """,
        routeId,
        directionId);
  }

  public int[] delaysForStopHourAnyRoute(String stopId, int directionId, int hourOfWeek) {
    return delays(
        """
        SELECT delay_seconds FROM delay_observation
        WHERE stop_id = ? AND direction_id = ? AND hour_of_week = ?
          AND cancelled = FALSE AND skipped = FALSE
        """,
        stopId,
        directionId,
        hourOfWeek);
  }

  private int[] delays(String sql, Object... args) {
    List<Integer> values = jdbc.query(sql, (rs, rowNum) -> rs.getInt("delay_seconds"), args);
    int[] delays = new int[values.size()];
    for (int i = 0; i < values.size(); i++) {
      delays[i] = values.get(i);
    }
    return delays;
  }

  public Optional<TripRow> findTrip(String tripId) {
    List<TripRow> rows =
        jdbc.query(
            "SELECT trip_id, route_id, service_id, headsign, direction_id FROM trip WHERE trip_id = ?",
            tripMapper(),
            tripId);
    return rows.stream().findFirst();
  }

  public Optional<StopRow> findStop(String stopId) {
    List<StopRow> rows =
        jdbc.query(
            "SELECT stop_id, stop_code, name, lat, lon FROM stop WHERE stop_id = ?",
            (rs, rowNum) ->
                new StopRow(
                    rs.getString("stop_id"),
                    rs.getString("stop_code"),
                    rs.getString("name"),
                    rs.getDouble("lat"),
                    rs.getDouble("lon")),
            stopId);
    return rows.stream().findFirst();
  }

  public Optional<RouteRow> findRoute(String routeId) {
    List<RouteRow> rows =
        jdbc.query(
            "SELECT route_id, short_name, long_name FROM route WHERE route_id = ?",
            (rs, rowNum) ->
                new RouteRow(rs.getString("route_id"), rs.getString("short_name"), rs.getString("long_name")),
            routeId);
    return rows.stream().findFirst();
  }

  public List<RouteRow> routes() {
    return jdbc.query(
        "SELECT route_id, short_name, long_name FROM route ORDER BY short_name",
        (rs, rowNum) ->
            new RouteRow(rs.getString("route_id"), rs.getString("short_name"), rs.getString("long_name")));
  }

  public List<StopTimeRow> stopTimesForTrip(String tripId) {
    return jdbc.query(
        """
        SELECT trip_id, stop_id, stop_sequence, arrival_time, departure_time
        FROM stop_time WHERE trip_id = ? ORDER BY stop_sequence
        """,
        (rs, rowNum) ->
            new StopTimeRow(
                rs.getString("trip_id"),
                rs.getString("stop_id"),
                rs.getInt("stop_sequence"),
                rs.getString("arrival_time"),
                rs.getString("departure_time")),
        tripId);
  }

  public List<BoardCall> upcomingCalls(String stopId, int directionId) {
    return jdbc.query(
        """
        SELECT t.trip_id, t.route_id, r.short_name, t.headsign, t.direction_id, t.service_id,
               st.stop_id, st.stop_sequence, st.arrival_time, st.departure_time
        FROM stop_time st
        JOIN trip t ON t.trip_id = st.trip_id
        JOIN route r ON r.route_id = t.route_id
        WHERE st.stop_id = ? AND t.direction_id = ?
        """,
        (rs, rowNum) ->
            new BoardCall(
                rs.getString("trip_id"),
                rs.getString("route_id"),
                rs.getString("short_name"),
                rs.getString("headsign"),
                rs.getInt("direction_id"),
                rs.getString("service_id"),
                rs.getString("stop_id"),
                rs.getInt("stop_sequence"),
                rs.getString("arrival_time"),
                rs.getString("departure_time")),
        stopId,
        directionId);
  }

  public Optional<Integer> latestLiveDelay(String tripId, String stopId) {
    List<Integer> rows =
        jdbc.query(
            """
            SELECT delay_seconds FROM delay_observation
            WHERE trip_id = ? AND stop_id = ? AND cancelled = FALSE AND skipped = FALSE
            ORDER BY observed_at DESC
            LIMIT 1
            """,
            (rs, rowNum) -> rs.getInt("delay_seconds"),
            tripId,
            stopId);
    return rows.stream().findFirst();
  }

  public List<ReliabilityRow> reliabilityByStopHour(String routeId, int directionId) {
    return jdbc.query(
        """
        SELECT stop_id, hour_of_week,
               COUNT(*) AS n,
               AVG(delay_seconds) AS mean_delay,
               PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY delay_seconds) AS p50,
               PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY delay_seconds) AS p90
        FROM delay_observation
        WHERE route_id = ? AND direction_id = ?
          AND cancelled = FALSE AND skipped = FALSE
        GROUP BY stop_id, hour_of_week
        HAVING COUNT(*) >= 8
        ORDER BY AVG(delay_seconds) DESC
        LIMIT 20
        """,
        (rs, rowNum) ->
            new ReliabilityRow(
                rs.getString("stop_id"),
                rs.getInt("hour_of_week"),
                rs.getInt("n"),
                rs.getDouble("mean_delay"),
                rs.getDouble("p50"),
                rs.getDouble("p90")),
        routeId,
        directionId);
  }

  public Optional<String> routeIdForShortName(String shortName) {
    List<String> rows =
        jdbc.query(
            "SELECT route_id FROM route WHERE short_name = ?",
            (rs, rowNum) -> rs.getString("route_id"),
            shortName);
    return rows.stream().findFirst();
  }

  public void analyzeDelayObservations() {
    jdbc.execute("ANALYZE delay_observation");
  }

  public String explain(String sql) {
    List<String> lines = jdbc.query("EXPLAIN ANALYZE " + sql, (rs, rowNum) -> rs.getString(1));
    return String.join("\n", lines);
  }

  @Transactional
  public void replaceMode(String mode) {
    putMeta("mode", mode);
  }

  private static RowMapper<TripRow> tripMapper() {
    return (rs, rowNum) ->
        new TripRow(
            rs.getString("trip_id"),
            rs.getString("route_id"),
            rs.getString("service_id"),
            rs.getString("headsign"),
            rs.getInt("direction_id"));
  }

  public record TripRow(
      String tripId, String routeId, String serviceId, String headsign, int directionId) {}

  public record StopRow(String stopId, String code, String name, double lat, double lon) {}

  public record RouteRow(String routeId, String shortName, String longName) {}

  public record StopTimeRow(
      String tripId, String stopId, int stopSequence, String arrivalTime, String departureTime) {}

  public record BoardCall(
      String tripId,
      String routeId,
      String routeShortName,
      String headsign,
      int directionId,
      String serviceId,
      String stopId,
      int stopSequence,
      String arrivalTime,
      String departureTime) {}

  public record ReliabilityRow(
      String stopId, int hourOfWeek, int n, double meanDelay, double p50, double p90) {}
}
