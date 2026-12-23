import type {
  EngineBoard,
  EngineDistribution,
  EngineReliability,
  EngineStatus,
} from "../../shared/engine.ts";
import { formatClock } from "../../shared/time.ts";

type Props = {
  status: EngineStatus;
  distribution: EngineDistribution | null;
  board: EngineBoard | null;
  reliability: EngineReliability | null;
};

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function secondsLabel(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}s`;
}

function hourLabel(hourOfWeek: number): string {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const day = days[Math.floor(hourOfWeek / 24)] ?? "?";
  const hour = hourOfWeek % 24;
  return `${day} ${String(hour).padStart(2, "0")}:00`;
}

export function ReliabilityPanel({ status, distribution, board, reliability }: Props) {
  const next = board?.departures[0];
  return (
    <section className="reliability" aria-label="Probabilistic reliability">
      <div className="reliability-head">
        <div>
          <p className="kicker">ETA engine</p>
          <h2>Delay history and arrival window</h2>
        </div>
        <p className={`mode ${status.dataLabel === "LIVE" ? "mode-live" : "mode-sample"}`}>
          {status.dataLabel}
        </p>
      </div>
      <p className="reliability-meta">
        {status.observationCount.toLocaleString("en-IE")} stored observations
        {status.freshnessSeconds != null ? ` · ingested ${status.freshnessSeconds}s ago` : ""}
        {status.redisReachable ? " · Redis cache on" : " · Redis unavailable, reading PostgreSQL"}
      </p>

      {next && (
        <div className="eta-band">
          <p className="kicker">Next bus arrival window</p>
          <p className="eta-band-times">
            <span>
              <span className="clock-label">p50</span>
              {formatClock(new Date(next.etaP50))}
            </span>
            <span>
              <span className="clock-label">p90</span>
              {formatClock(new Date(next.etaP90))}
            </span>
            <span>
              <span className="clock-label">p95</span>
              {formatClock(new Date(next.etaP95))}
            </span>
          </p>
          <p className="reliability-meta">
            Confidence {next.confidence.toLowerCase()} · fallback {next.fallbackLevel.toLowerCase()}
          </p>
        </div>
      )}

      {distribution && distribution.n > 0 && (
        <dl className="stat-grid">
          <div>
            <dt>Sample n</dt>
            <dd>{distribution.n}</dd>
          </div>
          <div>
            <dt>Mean delay</dt>
            <dd>{secondsLabel(distribution.meanSeconds)}</dd>
          </div>
          <div>
            <dt>Median p50</dt>
            <dd>{secondsLabel(distribution.p50Seconds)}</dd>
          </div>
          <div>
            <dt>p90 / p95</dt>
            <dd>
              {secondsLabel(distribution.p90Seconds)} / {secondsLabel(distribution.p95Seconds)}
            </dd>
          </div>
          <div>
            <dt>On-time rate</dt>
            <dd>
              {pct(distribution.onTimeRate)}
              <small>
                Wilson 95% CI {pct(distribution.onTimeWilsonCi95.low)}–
                {pct(distribution.onTimeWilsonCi95.high)}
              </small>
            </dd>
          </div>
          <div>
            <dt>Mean 95% CI</dt>
            <dd>
              {secondsLabel(distribution.meanCi95.low)} to{" "}
              {secondsLabel(distribution.meanCi95.high)}
            </dd>
          </div>
        </dl>
      )}

      {reliability && reliability.rows.length > 0 && (
        <div className="ranking">
          <p className="kicker">Most delayed stop-hours on this corridor</p>
          <ol>
            {reliability.rows.slice(0, 5).map((row) => (
              <li key={`${row.stopId}-${row.hourOfWeek}`}>
                <strong>{row.stopName}</strong>
                <span>
                  {hourLabel(row.hourOfWeek)} · mean {secondsLabel(row.meanDelaySeconds)} · n=
                  {row.n}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
