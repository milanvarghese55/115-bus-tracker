package ie.maynooth.transit.ingest;

public record IngestResult(
    String feedKind, String snapshotHash, int inserted, int duplicates, boolean replay) {}
