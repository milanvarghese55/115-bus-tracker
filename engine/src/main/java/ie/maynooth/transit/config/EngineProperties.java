package ie.maynooth.transit.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "transit")
public class EngineProperties {

  private String timezone = "Europe/Dublin";
  private String ntaApiKey = "";
  private String tripUpdatesUrl =
      "https://api.nationaltransport.ie/gtfsr/v2/TripUpdates?format=json";
  private String vehiclesUrl = "https://api.nationaltransport.ie/gtfsr/v2/Vehicles?format=json";
  private long pollMs = 30_000;
  private String demoGtfsDir = "../server/data/demo/gtfs";
  private String demoSnapshot = "../server/data/demo/realtime-snapshot.json";
  private int historyDays = 28;
  private boolean seedOnStartup = true;
  private Cache cache = new Cache();

  public boolean liveMode() {
    return ntaApiKey != null && !ntaApiKey.isBlank();
  }

  public String modeLabel() {
    return liveMode() ? "LIVE" : "DEMO";
  }

  public String getTimezone() {
    return timezone;
  }

  public void setTimezone(String timezone) {
    this.timezone = timezone;
  }

  public String getNtaApiKey() {
    return ntaApiKey;
  }

  public void setNtaApiKey(String ntaApiKey) {
    this.ntaApiKey = ntaApiKey;
  }

  public String getTripUpdatesUrl() {
    return tripUpdatesUrl;
  }

  public void setTripUpdatesUrl(String tripUpdatesUrl) {
    this.tripUpdatesUrl = tripUpdatesUrl;
  }

  public String getVehiclesUrl() {
    return vehiclesUrl;
  }

  public void setVehiclesUrl(String vehiclesUrl) {
    this.vehiclesUrl = vehiclesUrl;
  }

  public long getPollMs() {
    return pollMs;
  }

  public void setPollMs(long pollMs) {
    this.pollMs = pollMs;
  }

  public String getDemoGtfsDir() {
    return demoGtfsDir;
  }

  public void setDemoGtfsDir(String demoGtfsDir) {
    this.demoGtfsDir = demoGtfsDir;
  }

  public String getDemoSnapshot() {
    return demoSnapshot;
  }

  public void setDemoSnapshot(String demoSnapshot) {
    this.demoSnapshot = demoSnapshot;
  }

  public int getHistoryDays() {
    return historyDays;
  }

  public void setHistoryDays(int historyDays) {
    this.historyDays = historyDays;
  }

  public boolean isSeedOnStartup() {
    return seedOnStartup;
  }

  public void setSeedOnStartup(boolean seedOnStartup) {
    this.seedOnStartup = seedOnStartup;
  }

  public Cache getCache() {
    return cache;
  }

  public void setCache(Cache cache) {
    this.cache = cache;
  }

  public static class Cache {
    private int boardTtlSeconds = 30;
    private int etaTtlSeconds = 30;
    private int distributionTtlSeconds = 300;
    private int reliabilityTtlSeconds = 300;

    public int getBoardTtlSeconds() {
      return boardTtlSeconds;
    }

    public void setBoardTtlSeconds(int boardTtlSeconds) {
      this.boardTtlSeconds = boardTtlSeconds;
    }

    public int getEtaTtlSeconds() {
      return etaTtlSeconds;
    }

    public void setEtaTtlSeconds(int etaTtlSeconds) {
      this.etaTtlSeconds = etaTtlSeconds;
    }

    public int getDistributionTtlSeconds() {
      return distributionTtlSeconds;
    }

    public void setDistributionTtlSeconds(int distributionTtlSeconds) {
      this.distributionTtlSeconds = distributionTtlSeconds;
    }

    public int getReliabilityTtlSeconds() {
      return reliabilityTtlSeconds;
    }

    public void setReliabilityTtlSeconds(int reliabilityTtlSeconds) {
      this.reliabilityTtlSeconds = reliabilityTtlSeconds;
    }
  }
}
