export type EngineMode = "DEMO" | "LIVE";
export type DataLabel = "SIMULATED" | "LIVE";
export type ConfidenceTier = "HIGH" | "MEDIUM" | "LOW" | "TIMETABLE";
export type FallbackLevel = "STOP_HOUR" | "STOP_DAY_TYPE" | "ROUTE_DIRECTION" | "TIMETABLE";

export type ConfidenceInterval = {
  low: number;
  high: number;
};

export type EngineStatus = {
  mode: EngineMode;
  dataLabel: DataLabel;
  lastIngestAt: string | null;
  freshnessSeconds: number | null;
  observationCount: number;
  vehicleCount: number;
  redisReachable: boolean;
  cacheHits: number;
  cacheMisses: number;
  cacheFallbacks: number;
  cacheVersion: string | null;
};

export type EngineDistribution = {
  mode: EngineMode;
  dataLabel: DataLabel;
  routeId: string;
  stopId: string;
  directionId: number;
  hourOfWeek: number | null;
  dayType: string | null;
  n: number;
  meanSeconds: number;
  sampleStdDevSeconds: number;
  p50Seconds: number;
  p90Seconds: number;
  p95Seconds: number;
  onTimeRate: number;
  meanCi95: ConfidenceInterval;
  onTimeWilsonCi95: ConfidenceInterval;
  confidence: ConfidenceTier;
  fallbackLevel: FallbackLevel;
};

export type EngineBoardRow = {
  tripId: string;
  routeShortName: string;
  headsign: string;
  scheduled: string;
  etaP50: string;
  etaP90: string;
  etaP95: string;
  liveDelaySeconds: number | null;
  confidence: ConfidenceTier;
  fallbackLevel: FallbackLevel;
};

export type EngineBoard = {
  mode: EngineMode;
  dataLabel: DataLabel;
  stopId: string;
  stopName: string;
  directionId: number;
  distribution: {
    n: number;
    meanSeconds: number;
    p50Seconds: number;
    p90Seconds: number;
    p95Seconds: number;
    onTimeRate: number;
    onTimeWilsonCi95: ConfidenceInterval;
    confidence: ConfidenceTier;
    fallbackLevel: FallbackLevel;
  };
  departures: EngineBoardRow[];
};

export type EngineEta = {
  mode: EngineMode;
  dataLabel: DataLabel;
  tripId: string;
  stopId: string;
  destinationStopId: string;
  directionId: number;
  scheduledArrival: string;
  etaP50: string;
  etaP90: string;
  etaP95: string;
  predictedDelayP50Seconds: number;
  predictedDelayP90Seconds: number;
  predictedDelayP95Seconds: number;
  liveDelaySeconds: number | null;
  fallbackLevel: FallbackLevel;
  confidence: ConfidenceTier;
  sampleSize: number;
};

export type EngineReliability = {
  mode: EngineMode;
  dataLabel: DataLabel;
  routeId: string;
  directionId: number;
  rows: {
    stopId: string;
    stopName: string;
    hourOfWeek: number;
    n: number;
    meanDelaySeconds: number;
    p50Seconds: number;
    p90Seconds: number;
  }[];
};
