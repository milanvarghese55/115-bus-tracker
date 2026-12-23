package ie.maynooth.transit.stats;

/**
 * Two-sided 95% Student-t critical values for degrees of freedom 1..29.
 * Source: standard t table, rounded to 3 decimal places. For df &gt;= 30 the
 * caller should use z = 1.96 instead.
 */
public final class StudentT {

  private static final double[] T_95 = {
    0,
    12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
    2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086,
    2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045
  };

  private StudentT() {}

  public static double critical95(int degreesOfFreedom) {
    if (degreesOfFreedom < 1) {
      throw new IllegalArgumentException("degrees of freedom must be at least 1");
    }
    if (degreesOfFreedom >= T_95.length) {
      return DelayStatistics.Z_95;
    }
    return T_95[degreesOfFreedom];
  }
}
