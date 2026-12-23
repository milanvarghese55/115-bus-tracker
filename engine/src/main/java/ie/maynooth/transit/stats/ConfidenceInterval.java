package ie.maynooth.transit.stats;

/** A closed interval [low, high] for a 95% confidence statement. */
public record ConfidenceInterval(double low, double high) {}
