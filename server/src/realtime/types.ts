export type TripScheduleRelationship = "SCHEDULED" | "ADDED" | "UNSCHEDULED" | "CANCELED";

export type StopScheduleRelationship = "SCHEDULED" | "SKIPPED" | "NO_DATA";

export type StopTimeUpdate = {
  stopId?: string;
  stopSequence?: number;
  arrivalDelay?: number;
  arrivalTime?: number;
  departureDelay?: number;
  departureTime?: number;
  scheduleRelationship: StopScheduleRelationship;
};

export type TripUpdate = {
  tripId: string;
  routeId?: string;
  scheduleRelationship: TripScheduleRelationship;
  stopTimeUpdates: StopTimeUpdate[];
};

export type VehiclePosition = {
  id: string;
  tripId?: string;
  routeId?: string;
  latitude: number;
  longitude: number;
  bearing?: number;
  label?: string;
  timestamp?: number;
};

export type FeedMessage = {
  timestamp?: number;
  tripUpdates: TripUpdate[];
  vehicles: VehiclePosition[];
};
