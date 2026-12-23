package ie.maynooth.transit.cache;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import ie.maynooth.transit.persist.TransitRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/**
 * Read-through cache. Redis errors never escape: a miss or a down cache both
 * fall through to PostgreSQL.
 */
@Component
public class EngineCache {

  private static final Logger log = LoggerFactory.getLogger(EngineCache.class);

  private final StringRedisTemplate redis;
  private final ObjectMapper mapper;
  private final TransitRepository repository;
  private final Counter hits;
  private final Counter misses;
  private final Counter fallbacks;

  public EngineCache(
      StringRedisTemplate redis,
      ObjectMapper mapper,
      TransitRepository repository,
      MeterRegistry registry) {
    this.redis = redis;
    this.mapper = mapper;
    this.repository = repository;
    this.hits = Counter.builder("transit.cache.hits").register(registry);
    this.misses = Counter.builder("transit.cache.misses").register(registry);
    this.fallbacks = Counter.builder("transit.cache.fallbacks").register(registry);
  }

  public <T> Optional<T> get(String key, Class<T> type) {
    try {
      String json = redis.opsForValue().get(namespaced(key));
      if (json == null) {
        misses.increment();
        return Optional.empty();
      }
      hits.increment();
      return Optional.of(mapper.readValue(json, type));
    } catch (Exception ex) {
      fallbacks.increment();
      log.debug("Redis get failed, falling back to PostgreSQL: {}", ex.getMessage());
      return Optional.empty();
    }
  }

  public void put(String key, Object value, Duration ttl) {
    try {
      redis.opsForValue().set(namespaced(key), mapper.writeValueAsString(value), ttl);
    } catch (JsonProcessingException ex) {
      log.warn("Could not serialise cache value for {}", key);
    } catch (Exception ex) {
      fallbacks.increment();
      log.debug("Redis put failed: {}", ex.getMessage());
    }
  }

  public boolean redisReachable() {
    try {
      String pong = redis.getConnectionFactory().getConnection().ping();
      return pong != null;
    } catch (Exception ex) {
      return false;
    }
  }

  public double hitCount() {
    return hits.count();
  }

  public double missCount() {
    return misses.count();
  }

  public double fallbackCount() {
    return fallbacks.count();
  }

  private String namespaced(String key) {
    String version = repository.meta("cache_version");
    if (version == null) {
      version = "1";
    }
    return "engine:v" + version + ":" + key;
  }
}
