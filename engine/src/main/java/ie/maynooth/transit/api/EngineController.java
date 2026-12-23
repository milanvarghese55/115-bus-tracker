package ie.maynooth.transit.api;

import ie.maynooth.transit.api.dto.BoardDto;
import ie.maynooth.transit.api.dto.DistributionDto;
import ie.maynooth.transit.api.dto.EngineStatusDto;
import ie.maynooth.transit.api.dto.EtaDto;
import ie.maynooth.transit.api.dto.ReliabilityDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/engine/api")
@Validated
@Tag(name = "Transit engine")
public class EngineController {

  private final QueryService queries;

  public EngineController(QueryService queries) {
    this.queries = queries;
  }

  @GetMapping("/status")
  @Operation(summary = "Engine mode (LIVE vs DEMO), ingestion freshness, cache metrics")
  public EngineStatusDto status() {
    return queries.status();
  }

  @GetMapping("/distribution")
  @Operation(summary = "Empirical delay distribution for a route, stop, direction and time bucket")
  public DistributionDto distribution(
      @RequestParam(defaultValue = "115") String routeId,
      @RequestParam @NotBlank String stopId,
      @RequestParam(defaultValue = "1") @Min(0) @Max(1) int directionId,
      @RequestParam(required = false) @Min(0) @Max(167) Integer hourOfWeek,
      @RequestParam(required = false) String dayType) {
    return queries.distribution(routeId, stopId, directionId, hourOfWeek, dayType);
  }

  @GetMapping("/reliability")
  @Operation(summary = "Corridor ranking of the most delayed stop-hour buckets")
  public ReliabilityDto reliability(
      @RequestParam(defaultValue = "115") String routeId,
      @RequestParam(defaultValue = "1") @Min(0) @Max(1) int directionId) {
    return queries.reliability(routeId, directionId);
  }

  @GetMapping("/eta")
  @Operation(summary = "Probabilistic ETA window for a trip at a stop")
  public EtaDto eta(
      @RequestParam @NotBlank String tripId,
      @RequestParam @NotBlank String stopId,
      @RequestParam(required = false) String destinationStopId,
      @RequestParam(required = false) String serviceDate) {
    return queries.eta(tripId, stopId, destinationStopId, serviceDate);
  }

  @GetMapping("/board")
  @Operation(summary = "Probabilistic departure board for a stop and direction")
  public BoardDto board(
      @RequestParam @NotBlank String stopId,
      @RequestParam(defaultValue = "1") @Min(0) @Max(1) int directionId) {
    return queries.board(stopId, directionId);
  }
}
