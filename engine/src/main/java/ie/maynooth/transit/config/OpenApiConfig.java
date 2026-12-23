package ie.maynooth.transit.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

  @Bean
  public OpenAPI transitOpenApi() {
    return new OpenAPI()
        .info(
            new Info()
                .title("Irish Transit ETA Engine")
                .version("1.0.0")
                .description(
                    "GTFS-RT ingestion, delay distributions, and probabilistic ETAs for route 115. "
                        + "Responses are labelled DEMO/SIMULATED or LIVE."));
  }
}
