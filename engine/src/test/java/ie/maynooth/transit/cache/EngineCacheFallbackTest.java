package ie.maynooth.transit.cache;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import ie.maynooth.transit.persist.TransitRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

class EngineCacheFallbackTest {

  @Test
  void redisFailureLooksLikeAMissSoCallersHitPostgres() {
    StringRedisTemplate redis = mock(StringRedisTemplate.class);
    @SuppressWarnings("unchecked")
    ValueOperations<String, String> values = mock(ValueOperations.class);
    when(redis.opsForValue()).thenReturn(values);
    when(values.get(org.mockito.ArgumentMatchers.anyString()))
        .thenThrow(new RuntimeException("connection refused"));
    TransitRepository repository = mock(TransitRepository.class);
    when(repository.meta("cache_version")).thenReturn("1");

    EngineCache cache = new EngineCache(redis, new ObjectMapper(), repository, new SimpleMeterRegistry());
    assertTrue(cache.get("board:x", String.class).isEmpty());
    assertTrue(cache.fallbackCount() >= 1);
  }
}
