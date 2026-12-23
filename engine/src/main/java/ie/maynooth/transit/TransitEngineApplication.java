package ie.maynooth.transit;

import ie.maynooth.transit.config.EngineProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(EngineProperties.class)
public class TransitEngineApplication {

  public static void main(String[] args) {
    SpringApplication.run(TransitEngineApplication.class, args);
  }
}
