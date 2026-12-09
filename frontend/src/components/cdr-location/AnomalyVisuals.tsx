/**
 * Visual parts of the Location anomalies page: an overview (one tile per check) and one "journey" drawing per movement case
 * (the map of the cases is the real map, MapShell).
 * Everything is drawn from values the API returned (no site, time, distance or speed is invented here). No base map:
 * relative positions of serving-tower sites only. SVG attributes only - no inline styles (CSP style-src 'self').
 */
import { useId } from "react";

import { duration, eventTime } from "./format";

export type VizSite = { site_name?: string | null; time?: string; latitude?: number | null; longitude?: number | null };
export type VizInstance = {
  entity_index?: number;
  from?: VizSite;
  to?: VizSite;
  distance_km?: number;
  delta_seconds?: number;
  implied_speed_kmh?: number;
};
export type VizFinding = { rule_id: string; category?: string; count?: number; description?: string; instances?: VizInstance[] };
export type TileState = "hit" | "clear" | "pending";

const short = (s: string | null | undefined, n = 30) => {
  const v = (s ?? "").trim() || "unnamed site";
  return v.length > n ? `${v.slice(0, n - 1)}…` : v;
};
const isMovement = (f: { rule_id: string; category?: string }) => f.category === "movement" || f.rule_id.startsWith("LA-");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** One tile per check: red/amber when it found records, green when it found none, grey when it did not run. */
export function AnomalyOverview({
  findings,
  pending,
  name,
}: {
  findings: VizFinding[];
  pending: Array<[string, string]>;
  name: (id: string, description?: string) => string;
}) {
  const tiles: Array<{ id: string; label: string; count: number | null; state: TileState; kind: string }> = [
    ...findings.map((f) => ({
      id: f.rule_id,
      label: name(f.rule_id, f.description),
      count: num(f.count) ?? 0,
      state: ((num(f.count) ?? 0) > 0 ? "hit" : "clear") as TileState,
      kind: isMovement(f) ? "movement" : "quality",
    })),
    ...pending.map(([id, description]) => ({ id, label: name(id, description), count: null, state: "pending" as TileState, kind: "movement" })),
  ];
  if (!tiles.length) return null;
  return (
    <ul className="anomaly-tiles" data-section="anomaly-overview" aria-label="Anomaly overview">
      {tiles.map((t) => (
        <li key={t.id} className={`anomaly-tile tile-${t.state} tile-${t.kind}`} data-tile={t.id}>
          {t.state === "hit" ? (
            <a href={`#finding-${t.id}`} className="tile-link">
              <span className="tile-count">{t.count}</span>
              <span className="tile-label">{t.label}</span>
            </a>
          ) : (
            <div className="tile-link">
              <span className="tile-count">{t.state === "clear" ? "✓" : "–"}</span>
              <span className="tile-label">{t.label}</span>
              <span className="tile-kind">{t.state === "clear" ? "Nothing found" : "Not run – no limit entered"}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One case drawn as From → To, with the distance and time between them and a gauge against the limit used. */
export function JourneyCard({
  instance,
  ruleId,
  limits,
  who,
}: {
  instance: VizInstance;
  ruleId: string;
  limits: Record<string, number>;
  who: string;
}) {
  const titleId = useId();
  const W = 640;
  const H = 170;
  const AX = 80;
  const BX = W - 80;
  const Y = 58;
  const km = num(instance.distance_km);
  const sec = num(instance.delta_seconds);
  const speed = num(instance.implied_speed_kmh);
  const middle =
    ruleId === "LA-03" && (sec ?? 0) === 0
      ? `${km !== null ? `${km} km apart` : "two sites"} at the same moment`
      : [km !== null ? `${km} km` : null, sec !== null ? `in ${duration(sec)}` : null].filter(Boolean).join(" ");

  // gauge: speed against the speed limit (LA-01) or time apart against the window (LA-02 / LA-03)
  let gauge: { value: number; limit: number; valueText: string; limitText: string; over: boolean } | null = null;
  if (ruleId === "LA-01" && speed !== null && num(limits.max_speed_kmh) !== null) {
    const limit = limits.max_speed_kmh;
    gauge = { value: speed, limit, valueText: `≈ ${Math.round(speed)} km/h`, limitText: `limit ${limit} km/h`, over: speed > limit };
  } else if (ruleId === "LA-02" && sec !== null && num(limits.rapid_change_window_seconds) !== null) {
    const limit = limits.rapid_change_window_seconds;
    gauge = { value: sec, limit, valueText: `changed after ${duration(sec)}`, limitText: `window ${duration(limit)}`, over: sec <= limit };
  } else if (ruleId === "LA-03" && sec !== null && num(limits.concurrent_window_seconds) !== null) {
    const limit = limits.concurrent_window_seconds;
    gauge = { value: sec, limit, valueText: sec === 0 ? "same moment" : `${duration(sec)} apart`, limitText: `window ${duration(limit)}`, over: sec <= limit };
  }
  const scaleMax = gauge ? Math.max(gauge.value, gauge.limit, 1) * 1.15 : 1;
  const gx = (v: number) => AX + ((BX - AX) * Math.min(v, scaleMax)) / scaleMax;

  return (
    <figure className="viz journey" data-viz="journey">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="viz-svg">
        <title id={titleId}>{`${who}: ${short(instance.from?.site_name, 60)} to ${short(instance.to?.site_name, 60)}, ${middle}`}</title>
        <rect x="0" y="0" width={W} height={H} rx="8" className="journey-bg" />
        <text x="14" y="22" className="viz-axis">{who}</text>
        <line x1={AX} y1={Y} x2={BX} y2={Y} className="journey-line" />
        <circle cx={AX} cy={Y} r="10" className="journey-from" />
        <circle cx={BX} cy={Y} r="10" className="journey-to" />
        <text x={AX} y={Y + 4} textAnchor="middle" className="journey-pin-text">A</text>
        <text x={BX} y={Y + 4} textAnchor="middle" className="journey-pin-text">B</text>
        <text x={W / 2} y={Y - 12} textAnchor="middle" className="journey-middle">{middle}</text>
        <text x={AX} y={Y + 30} textAnchor="middle" className="viz-label">{short(instance.from?.site_name)}</text>
        <text x={AX} y={Y + 46} textAnchor="middle" className="viz-axis">{eventTime(instance.from?.time)}</text>
        <text x={BX} y={Y + 30} textAnchor="middle" className="viz-label">{short(instance.to?.site_name)}</text>
        <text x={BX} y={Y + 46} textAnchor="middle" className="viz-axis">{eventTime(instance.to?.time)}</text>
        {gauge && (
          <g data-gauge={ruleId}>
            <rect x={AX} y={H - 40} width={BX - AX} height="12" rx="6" className="bar-track" />
            <rect x={AX} y={H - 40} width={Math.max(4, gx(gauge.value) - AX)} height="12" rx="6" className={gauge.over ? "bar-movement" : "bar-ok"} />
            <line x1={gx(gauge.limit)} y1={H - 46} x2={gx(gauge.limit)} y2={H - 22} className="gauge-limit" />
            <text x={gx(gauge.limit)} y={H - 8} textAnchor="middle" className="viz-axis">{gauge.limitText}</text>
            <text x={AX} y={H - 48} className="journey-gauge-value">{gauge.valueText}</text>
          </g>
        )}
      </svg>
    </figure>
  );
}
