export type CallStatus = "on-time" | "early" | "delayed" | "cancelled" | "skipped";

export type StopDto = {
  stopId: string;
  name: string;
  displayName: string;
  code: string;
  lat: number;
  lon: number;
  featured: boolean;
};

export type DirectionDto = {
  id: string;
  label: string;
  hint: string;
};

export type RouteLineDto = {
  routeShortName: string;
  directionId: string;
  points: [number, number][];
};

export type RealtimeState = "sample" | "live" | "connecting" | "unavailable";

export type MetaResponse = {
  mode: "demo" | "live";
  timetable: "bundled" | "refreshed";
  realtime: RealtimeState;
  realtimeError: string | null;
  refreshError: string | null;
  agencyName: string;
  timezone: string;
  feedVersion: string;
  feedStartDate: string;
  feedEndDate: string;
  defaultStopId: string;
  defaultDirectionId: string;
  directions: DirectionDto[];
  stops: Record<string, StopDto[]>;
  routeLines: RouteLineDto[];
  refreshedAt: string | null;
};

export type DepartureDto = {
  tripId: string;
  routeShortName: string;
  routeLongName: string;
  headsign: string;
  kind: "departure" | "arrival";
  scheduled: string;
  expected: string;
  delaySeconds: number;
  status: CallStatus;
  stopSequence: number;
  serviceDate: string;
};

export type VehicleDto = {
  id: string;
  latitude: number;
  longitude: number;
  bearing?: number;
  label?: string;
  routeShortName?: string;
  headsign?: string;
  tripId?: string;
};

export type DeparturesResponse = {
  mode: "demo" | "live";
  realtime: RealtimeState;
  realtimeError: string | null;
  generatedAt: string;
  realtimeAt: string | null;
  stop: StopDto;
  directionId: string;
  departures: DepartureDto[];
  vehicles: VehicleDto[];
};

export type TripStopPhase = "passed" | "boarding" | "upcoming";

export type TripStopDto = {
  stopId: string;
  name: string;
  displayName: string;
  stopSequence: number;
  scheduled: string;
  expected: string;
  delaySeconds: number;
  status: CallStatus;
  kind: "departure" | "arrival";
  phase: TripStopPhase;
};

export type TripResponse = {
  mode: "demo" | "live";
  realtime: RealtimeState;
  generatedAt: string;
  tripId: string;
  routeShortName: string;
  routeLongName: string;
  headsign: string;
  directionId: string;
  serviceDate: string;
  boardingStopId: string;
  boardingSequence: number;
  defaultDestinationStopId: string | null;
  stops: TripStopDto[];
};
