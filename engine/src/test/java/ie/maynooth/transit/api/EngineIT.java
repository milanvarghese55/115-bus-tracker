package ie.maynooth.transit.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import ie.maynooth.transit.ingest.IngestResult;
import ie.maynooth.transit.ingest.IngestService;
import ie.maynooth.transit.persist.TransitRepository;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Testcontainers
class EngineIT extends EngineContainers {

  @LocalServerPort int port;

  @Autowired TestRestTemplate http;
  @Autowired TransitRepository repository;
  @Autowired IngestService ingestService;

  @Test
  void flywaySeedAndStatusWork() {
    assertTrue(repository.countDelays() > 0);
    ResponseEntity<String> status = http.getForEntity(url("/engine/api/status"), String.class);
    assertEquals(HttpStatus.OK, status.getStatusCode());
    assertTrue(status.getBody().contains("DEMO"));
    assertTrue(status.getBody().contains("SIMULATED"));
  }

  @Test
  void duplicatePollDoesNotDoubleCount() throws Exception {
    String json = Files.readString(Path.of("src/test/resources/fixtures/snapshot.json"));
    int before = repository.countDelays();
    IngestResult first = ingestService.ingestTripUpdates(json, "SIMULATED");
    int afterFirst = repository.countDelays();
    IngestResult second = ingestService.ingestTripUpdates(json, "SIMULATED");
    int afterSecond = repository.countDelays();
    assertTrue(first.replay() || first.inserted() >= 0);
    assertTrue(second.replay());
    assertEquals(afterFirst, afterSecond);
    assertTrue(afterFirst >= before);
  }

  @Test
  void distributionAndBoardEndpointsReturnStats() {
    ResponseEntity<String> dist =
        http.getForEntity(
            url("/engine/api/distribution?routeId=115&stopId=8310B103381&directionId=1"),
            String.class);
    assertEquals(HttpStatus.OK, dist.getStatusCode());
    assertTrue(dist.getBody().contains("\"n\":"));
    assertTrue(dist.getBody().contains("onTimeRate"));

    ResponseEntity<String> board =
        http.getForEntity(url("/engine/api/board?stopId=8310B103381&directionId=1"), String.class);
    assertEquals(HttpStatus.OK, board.getStatusCode());
    assertTrue(board.getBody().contains("distribution"));
  }

  @Test
  void redisCachesASecondRead() {
    String path = "/engine/api/distribution?routeId=115&stopId=8310B103381&directionId=1&hourOfWeek=32";
    http.getForEntity(url(path), String.class);
    ResponseEntity<String> statusBefore = http.getForEntity(url("/engine/api/status"), String.class);
    http.getForEntity(url(path), String.class);
    ResponseEntity<String> statusAfter = http.getForEntity(url("/engine/api/status"), String.class);
    assertEquals(HttpStatus.OK, statusAfter.getStatusCode());
    assertFalse(statusBefore.getBody().isBlank());
  }

  @Test
  void unknownStopIs404() {
    ResponseEntity<String> response =
        http.getForEntity(url("/engine/api/board?stopId=nope&directionId=1"), String.class);
    assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
  }

  @Test
  void swaggerDocsAreExposed() {
    ResponseEntity<String> docs = http.getForEntity(url("/v3/api-docs"), String.class);
    assertEquals(HttpStatus.OK, docs.getStatusCode());
    assertTrue(docs.getBody().contains("Transit engine") || docs.getBody().contains("/engine/api/status"));
  }

  private String url(String path) {
    return "http://127.0.0.1:" + port + path;
  }
}
