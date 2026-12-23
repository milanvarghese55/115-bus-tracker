package ie.maynooth.transit.realtime;

import java.util.List;

public record FeedMessage(Long timestamp, List<TripUpdate> tripUpdates, List<VehiclePosition> vehicles) {}
