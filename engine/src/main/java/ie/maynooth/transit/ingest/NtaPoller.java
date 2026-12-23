package ie.maynooth.transit.ingest;

import ie.maynooth.transit.config.EngineProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class NtaPoller {

  private static final Logger log = LoggerFactory.getLogger(NtaPoller.class);

  private final EngineProperties properties;
  private final IngestService ingestService;
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  public NtaPoller(EngineProperties properties, IngestService ingestService) {
    this.properties = properties;
    this.ingestService = ingestService;
  }

  @Scheduled(fixedDelayString = "${transit.poll-ms:30000}")
  public void poll() {
    if (!properties.liveMode()) {
      return;
    }
    pollFeed(properties.getTripUpdatesUrl(), true);
    pollFeed(properties.getVehiclesUrl(), false);
  }

  private void pollFeed(String url, boolean tripUpdates) {
    try {
      HttpRequest request =
          HttpRequest.newBuilder(URI.create(url))
              .timeout(Duration.ofSeconds(20))
              .header("x-api-key", properties.getNtaApiKey())
              .GET()
              .build();
      HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() != 200) {
        log.warn("NTA {} returned HTTP {}", tripUpdates ? "TripUpdates" : "Vehicles", response.statusCode());
        return;
      }
      IngestResult result =
          tripUpdates
              ? ingestService.ingestTripUpdates(response.body(), "LIVE")
              : ingestService.ingestVehicles(response.body(), "LIVE");
      log.info(
          "Ingested {} inserted={} duplicates={} replay={}",
          result.feedKind(),
          result.inserted(),
          result.duplicates(),
          result.replay());
    } catch (Exception ex) {
      log.warn("NTA poll failed: {}", ex.getMessage());
    }
  }
}
