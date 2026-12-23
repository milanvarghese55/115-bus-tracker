package ie.maynooth.transit.stats;

/**
 * Wilson score interval for a binomial proportion. Preferred over the normal
 * approximation p̂ ± z√(p̂(1-p̂)/n) because it stays inside [0, 1] and behaves
 * when the sample is small or the rate is near 0 or 1.
 */
public final class WilsonScore {

  private WilsonScore() {}

  public static ConfidenceInterval interval(int successes, int n, double z) {
    if (n <= 0) {
      return new ConfidenceInterval(0, 0);
    }
    double phat = successes / (double) n;
    double z2 = z * z;
    double denom = 1 + z2 / n;
    double centre = (phat + z2 / (2.0 * n)) / denom;
    double inner = (phat * (1 - phat) / n) + (z2 / (4.0 * n * n));
    double margin = (z * Math.sqrt(inner)) / denom;
    double low = Math.max(0, centre - margin);
    double high = Math.min(1, centre + margin);
    return new ConfidenceInterval(low, high);
  }
}
