package ie.maynooth.transit.ingest;

import ie.maynooth.transit.gtfs.GtfsCatalog;
import org.springframework.stereotype.Component;

@Component
public class CatalogHolder {

  private volatile GtfsCatalog catalog;

  public GtfsCatalog get() {
    return catalog;
  }

  public void set(GtfsCatalog catalog) {
    this.catalog = catalog;
  }
}
