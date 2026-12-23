-- Static GTFS extract for routes 115, 115C and 115X.
CREATE TABLE route (
  route_id VARCHAR(64) PRIMARY KEY,
  short_name VARCHAR(16) NOT NULL,
  long_name TEXT
);

CREATE TABLE stop (
  stop_id VARCHAR(64) PRIMARY KEY,
  stop_code VARCHAR(32),
  name TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lon DOUBLE PRECISION
);

CREATE TABLE trip (
  trip_id VARCHAR(64) PRIMARY KEY,
  route_id VARCHAR(64) NOT NULL REFERENCES route (route_id),
  service_id VARCHAR(32) NOT NULL,
  headsign TEXT,
  direction_id SMALLINT NOT NULL
);

CREATE TABLE stop_time (
  trip_id VARCHAR(64) NOT NULL REFERENCES trip (trip_id),
  stop_id VARCHAR(64) NOT NULL REFERENCES stop (stop_id),
  stop_sequence INT NOT NULL,
  arrival_time VARCHAR(16) NOT NULL,
  departure_time VARCHAR(16) NOT NULL,
  PRIMARY KEY (trip_id, stop_sequence)
);

CREATE INDEX stop_time_stop_idx ON stop_time (stop_id);

-- One row per poll of a GTFS-RT feed (or one demo seed). The snapshot hash
-- makes a second poll of the same payload a no-op at the run level.
CREATE TABLE ingest_run (
  id BIGSERIAL PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ,
  mode VARCHAR(16) NOT NULL,
  feed_kind VARCHAR(32) NOT NULL,
  feed_timestamp BIGINT,
  snapshot_hash VARCHAR(64) NOT NULL,
  inserted_count INT NOT NULL DEFAULT 0,
  duplicate_count INT NOT NULL DEFAULT 0,
  UNIQUE (feed_kind, snapshot_hash)
);

-- Delay samples used by the statistics engine. observation_key is the
-- idempotency key: polling the same snapshot twice cannot double-count.
CREATE TABLE delay_observation (
  id BIGSERIAL PRIMARY KEY,
  observation_key VARCHAR(192) NOT NULL UNIQUE,
  ingest_run_id BIGINT REFERENCES ingest_run (id),
  source VARCHAR(16) NOT NULL,
  trip_id VARCHAR(64) NOT NULL,
  route_id VARCHAR(64) NOT NULL,
  stop_id VARCHAR(64) NOT NULL,
  direction_id SMALLINT NOT NULL,
  stop_sequence INT,
  delay_seconds INT NOT NULL,
  scheduled_at TIMESTAMPTZ,
  observed_at TIMESTAMPTZ NOT NULL,
  hour_of_week SMALLINT NOT NULL,
  day_type VARCHAR(16) NOT NULL,
  cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  skipped BOOLEAN NOT NULL DEFAULT FALSE
);

-- Hot path: delay distribution for (route, stop, direction, hour_of_week)
-- over a time window. observed_at is last so range scans stay cheap.
CREATE INDEX delay_obs_hot_idx
  ON delay_observation (route_id, stop_id, direction_id, hour_of_week, observed_at);

CREATE INDEX delay_obs_stop_day_idx
  ON delay_observation (route_id, stop_id, direction_id, day_type, observed_at);

CREATE INDEX delay_obs_route_dir_idx
  ON delay_observation (route_id, direction_id, observed_at);

CREATE TABLE vehicle_observation (
  id BIGSERIAL PRIMARY KEY,
  observation_key VARCHAR(192) NOT NULL UNIQUE,
  ingest_run_id BIGINT REFERENCES ingest_run (id),
  source VARCHAR(16) NOT NULL,
  vehicle_id VARCHAR(64) NOT NULL,
  trip_id VARCHAR(64),
  route_id VARCHAR(64),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  bearing DOUBLE PRECISION,
  observed_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE engine_meta (
  meta_key VARCHAR(64) PRIMARY KEY,
  meta_value TEXT NOT NULL
);

INSERT INTO engine_meta (meta_key, meta_value) VALUES
  ('cache_version', '1'),
  ('mode', 'DEMO');
