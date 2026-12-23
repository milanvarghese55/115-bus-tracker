package ie.maynooth.transit.api;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Testcontainers
class RedisFallbackIT {

  @Container
  @ServiceConnection
  static final PostgreSQLContainer<?> POSTGRES =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:16"))
          .withDatabaseName("transit")
          .withUsername("transit")
          .withPassword("transit");

  @Container
  @ServiceConnection(name = "redis")
  static final GenericContainer<?> REDIS =
      new GenericContainer<>(DockerImageName.parse("redis:7")).withExposedPorts(6379);

  @LocalServerPort int port;
  @Autowired TestRestTemplate http;

  @Test
  void postgresStillServesWhenRedisIsDown() {
    REDIS.stop();
    ResponseEntity<String> dist =
        http.getForEntity(
            "http://127.0.0.1:"
                + port
                + "/engine/api/distribution?routeId=115&stopId=8310B103381&directionId=1",
            String.class);
    assertEquals(HttpStatus.OK, dist.getStatusCode());
    ResponseEntity<String> board =
        http.getForEntity(
            "http://127.0.0.1:" + port + "/engine/api/board?stopId=8310B103381&directionId=1",
            String.class);
    assertEquals(HttpStatus.OK, board.getStatusCode());
  }
}
