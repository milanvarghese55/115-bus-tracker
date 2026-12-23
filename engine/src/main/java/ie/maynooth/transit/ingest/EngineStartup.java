package ie.maynooth.transit.ingest;

import ie.maynooth.transit.config.EngineProperties;
import ie.maynooth.transit.gtfs.GtfsCatalog;
import ie.maynooth.transit.persist.TransitRepository;
import java.nio.file.Files;
import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class EngineStartup implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(EngineStartup.class);

  private final EngineProperties properties;
  private final TransitRepository repository;
  private final CatalogHolder catalogHolder;
  private final DemoHistorySeeder seeder;
  private final IngestService ingestService;

  public EngineStartup(
      EngineProperties properties,
      TransitRepository repository,
      CatalogHolder catalogHolder,
      DemoHistorySeeder seeder,
      IngestService ingestService) {
    this.properties = properties;
    this.repository = repository;
    this.catalogHolder = catalogHolder;
    this.seeder = seeder;
    this.ingestService = ingestService;
  }

  @Override
  public void run(ApplicationArguments args) throws Exception {
    Path gtfsDir = Path.of(properties.getDemoGtfsDir());
    if (!Files.isDirectory(gtfsDir)) {
      throw new IllegalStateException("Demo GTFS directory not found: " + gtfsDir.toAbsolutePath());
    }
    GtfsCatalog catalog = GtfsCatalog.load(gtfsDir);
    catalogHolder.set(catalog);
    repository.upsertCatalog(catalog);
    repository.replaceMode(properties.modeLabel());
    log.info(
        "Loaded GTFS catalog: {} routes, {} stops, {} trips. Mode {}",
        catalog.routes().size(),
        catalog.stops().size(),
        catalog.trips().size(),
        properties.modeLabel());

    if (properties.isSeedOnStartup() && !properties.liveMode()) {
      seeder.seed(catalog);
      Path snapshot = Path.of(properties.getDemoSnapshot());
      if (Files.isRegularFile(snapshot)) {
        String json = Files.readString(snapshot);
        ingestService.ingestTripUpdates(json, "SIMULATED");
      }
    }
  }
}
