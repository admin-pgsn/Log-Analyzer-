/**
 * D3-08 Location anomalies: POST /cases/{case}/analysis/anomalies.
 * Data-quality findings DQ-01 … DQ-06 and, when the analyst supplies the thresholds, movement indicators
 * LA-01 (impossible travel), LA-02 (rapid tower change) and LA-03 (possible cloning / concurrent use).
 * A limit the analyst leaves empty takes a proposed default (DR-18 has no approved value); the result lists the defaults used.
 * No severity or confidence is shown (none is approved).
 */
import { useState } from "react";

import { ANALYSIS_TIMEOUT_MS, type FetchLike } from "../../api/cdr-location/client";
import { casePrefix } from "../../api/cdr-location/request";
import { useApiCall } from "../../api/cdr-location/useApiCall";
import { CallStatus, EmptyState, FormProblem } from "../../components/cdr-location/ApiStatus";
import { useActiveNumbers } from "../../components/cdr-location/activeNumbers";
import { AnomalyOverview, JourneyCard } from "../../components/cdr-location/AnomalyVisuals";
import { LazyMapShell } from "../../components/cdr-location/map/LazyMapShell";
import { startBasemap } from "../../components/cdr-location/map/openMap";
import type { MapLabel, MapPoint } from "../../components/cdr-location/map/MapShell";
import { asArray, asRecord, duration, eventTime, ruleLabel, shortRef, text } from "../../components/cdr-location/format";
import { EntityFields, PeriodFields, SafeForm, entityBody, entityProblem, periodBody, recentPeriod, type EntityDraft, type PeriodDraft } from "../../components/cdr-location/forms";
import { IndicatorDisclaimer, PartialNotice, ServerNotices, ThresholdsPendingNotice, plainNotice } from "../../components/cdr-location/Notices";
import { Generated, RecordIds, ScreenFrame } from "./common";

type Finding = {
  rule_id: string;
  rule_version?: string;
  category?: string;
  description?: string;
  count?: number;
  record_ids?: string[];
  explanation?: string;
  instances?: Instance[];
  instances_truncated?: boolean;
};
type Site = { site_name?: string | null; time?: string; record_id?: string; latitude?: number | null; longitude?: number | null };
type Instance = {
  entity_index?: number;
  from?: Site;
  to?: Site;
  distance_km?: number;
  delta_seconds?: number;
  implied_speed_kmh?: number;
  record_ids?: string[];
};
type AnomalyData = {
  findings?: Finding[];
  rules_evaluated?: Record<string, string>;
  rules_pending?: Record<string, string>;
  records_considered?: number;
  partial?: boolean;
  notice?: string;
  movement_parameters?: Record<string, number>;
  movement_defaults_used?: Record<string, number>;
  movement_limitations?: string[];
};

type MovementDraft = { speed: string; distance: string; rapid: string; concurrent: string };

/** Plain labels of the four movement limits (also used in the validation messages). */
export const LABEL = {
  speed: "Impossible travel – faster than (km/h)",
  distance: "Only count moves farther than (km)",
  rapid: "Rapid tower change – within (seconds)",
  concurrent: "Same number in two places – within (seconds)",
} as const;

/** Shown inside the empty boxes: the server's proposed defaults (it reports the values it really used with each result). */
const DEFAULT_HINT = { speed: "900 (default)", distance: "50 (default)", rapid: "60 (default)", concurrent: "60 (default)" } as const;
const UNIT: Record<string, string> = { max_speed_kmh: "km/h", min_distance_km: "km", rapid_change_window_seconds: "s", concurrent_window_seconds: "s" };

/** The checks in words (the API sends only a code). Data-quality checks are named by their own description. */
const RULE_NAME: Record<string, string> = {
  "DQ-01": "No tower data in record",
  "DQ-02": "Tower not in tower list",
  "DQ-03": "Area code does not match tower",
  "DQ-04": "Unclear whose location",
  "DQ-05": "Same time, two places",
  "DQ-06": "Tower has no map position",
  "LA-01": "Impossible travel",
  "LA-02": "Rapid tower change",
  "LA-03": "Same number in two places at once",
};
export function ruleName(id: string, description?: string): string {
  return RULE_NAME[id] ?? (description ? description.replace(/\s*\([^)]*\)\s*$/, "") : id);
}
/** Each check in plain words: what the finding means and what the analyst can do about it. */
const PLAIN: Record<string, { means: string; todo: string }> = {
  "DQ-01": {
    means: "These calls have no tower (cell ID and LAC) in the CDR, or the value cannot be read, so they cannot be placed on the map.",
    todo: "Check that the tower columns of the CDR file were mapped when it was imported.",
  },
  "DQ-02": {
    means: "The tower used by these calls is not in the tower list (or not valid on the call date), so they cannot be placed on the map.",
    todo: "Import and release the operator's tower list that covers these towers and dates.",
  },
  "DQ-03": {
    means: "The area code (LAC/TAC) in these calls differs from the area code in the tower list.",
    todo: "Check the tower list or the CDR for a wrong area code.",
  },
  "DQ-04": {
    means: "The tower list does not say whose location the tower shows (caller or receiver).",
    todo: "Set the cell attribution (a_party / b_party) in the tower list.",
  },
  "DQ-05": {
    means: "The same number has two calls at exactly the same second from two different towers.",
    todo: "Open both calls: this is often a duplicate record, a clock error or two SIMs.",
  },
  "DQ-06": {
    means: "The tower is in the tower list but has no latitude and longitude, so it cannot be drawn.",
    todo: "Add the coordinates of this tower to the tower list.",
  },
  "LA-01": {
    means: "Between two calls the number seems to move faster than the speed limit you set.",
    todo: "Check the two calls: a wrong tower position, a clock error or a cloned SIM can cause this.",
  },
  "LA-02": {
    means: "The number switched to another tower within the time window you set.",
    todo: "Usually normal near tower borders; review it if it happens often.",
  },
  "LA-03": {
    means: "The number was seen at two distant towers at (nearly) the same moment.",
    todo: "Check for a cloned SIM, a second handset or a data error.",
  },
};
const categoryWord = (c?: string) => (!c || c === "data_quality" ? "Data quality" : c === "movement" ? "Movement" : c.replace(/_/g, " "));
const NO_MOVEMENT: MovementDraft = { speed: "", distance: "", rapid: "", concurrent: "" };

function numberProblem(label: string, value: string, min: number, max: number, whole: boolean): string | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n))) {
    return `${label} must be ${whole ? "a whole number" : "a number"} from ${min} to ${max}.`;
  }
  return null;
}

/** Returns the first problem with the optional movement thresholds, or null. */
export function movementProblem(m: MovementDraft): string | null {
  return (
    numberProblem(LABEL.speed, m.speed, 0.1, 3000, false) ||
    numberProblem(LABEL.distance, m.distance, 0, 20000, false) ||
    numberProblem(LABEL.rapid, m.rapid, 1, 86400, true) ||
    numberProblem(LABEL.concurrent, m.concurrent, 0, 86400, true)
  );
}

/** Only the thresholds the analyst typed; an empty field is not sent, so the rule stays pending. */
export function movementBody(m: MovementDraft): Record<string, number> {
  const out: Record<string, number> = {};
  if (m.speed.trim() !== "") out.max_speed_kmh = Number(m.speed);
  if (m.distance.trim() !== "") out.min_distance_km = Number(m.distance);
  if (m.rapid.trim() !== "") out.rapid_change_window_seconds = Number(m.rapid);
  if (m.concurrent.trim() !== "") out.concurrent_window_seconds = Number(m.concurrent);
  return out;
}

function InstanceTable({ finding }: { finding: Finding }) {
  const rows = asArray<Instance>(finding.instances);
  if (!rows.length) return null;
  return (
    <details className="why as-table">
      <summary>Show as table</summary>
    <div className="table-scroll" data-section={`instances-${finding.rule_id}`}>
      <table className="data-table">
        <caption>{ruleName(finding.rule_id, finding.description)}: the cases found{finding.instances_truncated ? " (the first ones only)" : ""}</caption>
        <thead>
          <tr><th>Number or device</th><th>From</th><th>To</th><th>Distance</th><th>Time apart</th><th>Implied speed</th><th>Records</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${finding.rule_id}-${i}`}>
              <td>{typeof r.entity_index === "number" ? `#${r.entity_index + 1}` : "–"}</td>
              <td>{text(r.from?.site_name)} <span className="muted">{eventTime(r.from?.time)}</span></td>
              <td>{text(r.to?.site_name)} <span className="muted">{eventTime(r.to?.time)}</span></td>
              <td>{typeof r.distance_km === "number" ? `${r.distance_km} km` : "–"}</td>
              <td>{duration(r.delta_seconds)}</td>
              <td>{r.implied_speed_kmh === undefined ? "–" : `${text(r.implied_speed_kmh)} km/h`}</td>
              <td><RecordIds ids={(r.record_ids ?? []).map((id) => shortRef(id))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </details>
  );
}

const MAX_JOURNEYS = 6; // drawn cases per finding; the table under "Show as table" lists all the API returned

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Where the cases happened, on the real map: a marker per site and a dashed line from the first record to the second. */
function AnomalyMap({ rows }: { rows: Instance[] }) {
  const located = rows.filter((r) => isNum(r.from?.latitude) && isNum(r.from?.longitude) && isNum(r.to?.latitude) && isNum(r.to?.longitude));
  if (!located.length) return null;
  const sites = new Map<string, MapLabel>();
  for (const r of located) {
    for (const s of [r.from as Site, r.to as Site]) {
      const id = `${s.latitude},${s.longitude}`;
      if (!sites.has(id)) sites.set(id, { id, latitude: s.latitude as number, longitude: s.longitude as number, text: s.site_name ?? "unnamed site", kind: "tower" });
    }
  }
  const points: MapPoint[] = [...sites.values()].map(({ id, latitude, longitude }) => ({ id, latitude, longitude }));
  const segments = located.map((r) => [
    [r.from?.latitude as number, r.from?.longitude as number],
    [r.to?.latitude as number, r.to?.longitude as number],
  ]) as Array<[[number, number], [number, number]]>;
  return (
    <div className="analysis-map" data-viz="anomaly-map" data-sites={points.length} data-segments={segments.length}>
      <LazyMapShell basemap={startBasemap()} points={points} labels={[...sites.values()]} segments={segments} fit />
    </div>
  );
}

/** A movement finding drawn: where it happened, then each case as A → B with a gauge against the limit used. */
function MovementVisual({ finding, limits, who }: { finding: Finding; limits: Record<string, number>; who: (index?: number) => string }) {
  const rows = asArray<Instance>(finding.instances);
  if (!rows.length) return null;
  return (
    <div className="movement-visual" data-section={`visual-${finding.rule_id}`}>
      <AnomalyMap rows={rows} />
      <div className="journey-list">
        {rows.slice(0, MAX_JOURNEYS).map((r, i) => (
          <JourneyCard key={`${finding.rule_id}-j${i}`} instance={r} ruleId={finding.rule_id} limits={limits} who={who(r.entity_index)} />
        ))}
      </div>
      {rows.length > MAX_JOURNEYS && <p className="hint">{MAX_JOURNEYS} of {rows.length} cases drawn; all are listed under “Show as table”.</p>}
    </div>
  );
}

function RuleList({ caption, rules, pending }: { caption: string; rules: unknown; pending?: boolean }) {
  const entries = Object.entries(asRecord(rules)).filter((e): e is [string, string] => typeof e[1] === "string");
  if (!entries.length) return null;
  return (
    <section className={pending ? "rules rules-pending" : "rules"} data-section={pending ? "rules-pending" : "rules-evaluated"}>
      <h4>{caption}</h4>
      <ul>
        {entries.map(([id, description]) => (
          <li key={id}>
            <strong>{ruleName(id, description)}</strong> – {plainNotice(description)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AnomaliesScreen({ caseId, fetchImpl }: { caseId: string; fetchImpl?: FetchLike }) {
  const call = useApiCall<AnomalyData>(fetchImpl, ANALYSIS_TIMEOUT_MS);
  const [entities, setEntities] = useState<EntityDraft[]>([]);
  const [period, setPeriod] = useState<PeriodDraft>(() => recentPeriod(365)); // the last 12 months until changed
  const [problem, setProblem] = useState<string | null>(null);
  const [move, setMove] = useState<MovementDraft>(NO_MOVEMENT);
  const [sent, setSent] = useState<EntityDraft[]>([]); // the identifiers of the last run (cases name them by index)
  const active = useActiveNumbers(caseId);

  const submit = () => {
    const p = periodBody(period);
    const problemText = !p.ok ? p.problem : entityProblem(entities, 0, 10) || movementProblem(move);
    setProblem(problemText);
    if (!p.ok || problemText) return;
    setSent(entities.map((e) => ({ ...e, value: e.value.trim() })));
    void call.run({
      method: "POST",
      path: `${casePrefix(caseId)}/analysis/anomalies`,
      body: { time_from: p.time_from, time_to: p.time_to, entities: entityBody(entities), ...movementBody(move) },
    });
  };

  const data = call.state.status === "success" ? call.state.envelope.data : null;
  const findings = asArray<Finding>(data?.findings);
  // a check that ran and found nothing is shown as a green tile, not as an empty card
  const hits = findings.filter((f) => typeof f.count !== "number" || f.count > 0);
  const clear = findings.filter((f) => typeof f.count === "number" && f.count === 0);
  const pending = Object.entries(asRecord(data?.rules_pending)).filter((e): e is [string, string] => typeof e[1] === "string");
  const limits = Object.fromEntries(
    Object.entries(asRecord(data?.movement_parameters)).filter((e): e is [string, number] => typeof e[1] === "number"),
  );
  const total = typeof data?.records_considered === "number" ? data.records_considered : 0;
  const who = (index?: number) =>
    typeof index === "number" ? (sent[index]?.value ? `${sent[index].value}` : `Number or device #${index + 1}`) : "Number or device";
  const movementHits = hits.filter((f) => f.category === "movement" || f.rule_id.startsWith("LA-")).length;

  return (
    <ScreenFrame view="anomalies" caseId={caseId} title="Location anomalies">
      <section className="panel" aria-label="Anomaly filters">
      <SafeForm label="Anomaly query" onSubmit={submit}>
        <PeriodFields period={period} onChange={setPeriod} />
        <EntityFields
          entities={entities}
          onChange={setEntities}
          min={0}
          max={10}
          legend="Number or device"
          note="Needed only for the movement checks."
          suggestions={active}
        />
        <details className="more-filters" data-section="movement-fields">
          <summary>Movement checks (optional)</summary>
          <p className="hint">Leave a box empty to use the default shown in it, or type your own limit. Defaults are proposed values, not an approved standard.</p>
          <label>{LABEL.speed}
            <input inputMode="decimal" placeholder={DEFAULT_HINT.speed} value={move.speed} onChange={(e) => setMove({ ...move, speed: e.target.value })} />
          </label>
          <label>{LABEL.distance}
            <input inputMode="decimal" placeholder={DEFAULT_HINT.distance} value={move.distance} onChange={(e) => setMove({ ...move, distance: e.target.value })} />
          </label>
          <label>{LABEL.rapid}
            <input inputMode="numeric" placeholder={DEFAULT_HINT.rapid} value={move.rapid} onChange={(e) => setMove({ ...move, rapid: e.target.value })} />
          </label>
          <label>{LABEL.concurrent}
            <input inputMode="numeric" placeholder={DEFAULT_HINT.concurrent} value={move.concurrent} onChange={(e) => setMove({ ...move, concurrent: e.target.value })} />
          </label>
          <p className="hint">Impossible travel uses the speed and the distance. Rapid tower change uses its window. Same number in two places uses its window and the distance.</p>
        </details>
        <FormProblem problem={problem} />
        <div className="form-actions">
          <button type="submit">Run anomaly checks</button>
        </div>
      </SafeForm>
      </section>
      <CallStatus state={call.state} />
      {call.state.status === "success" && data && (
        <>
          <PartialNotice partial={data.partial} />
          <p className="summary-line anomaly-summary" data-section="anomaly-summary">
            <strong>{text(data.records_considered)}</strong> records checked · <strong>{hits.length}</strong> problem{hits.length === 1 ? "" : "s"} found
          </p>
          <AnomalyOverview findings={findings} pending={[]} name={ruleName} />
          {pending.length > 0 && (
            <p className="hint pending-hint" data-section="pending-hint">
              Movement checks are off. Add a number and set limits under “Movement checks” to turn them on.
            </p>
          )}
          {movementHits === 0 && Object.keys(asRecord(data.movement_defaults_used)).length > 0 && sent.length > 0 && (
            <p className="hint pending-hint" data-notice="movement-defaults-hint">
              No movement problem with the default limits. Set your own limits under “Movement checks” to look closer.
            </p>
          )}
          {hits.length === 0 ? (
            <EmptyState>No problems found.</EmptyState>
          ) : (
            hits.map((f) => (
              <article
                key={f.rule_id}
                id={`finding-${f.rule_id}`}
                className={`finding finding-${f.category === "movement" || f.rule_id.startsWith("LA-") ? "movement" : "quality"}`}
                data-rule={f.rule_id}
              >
                <div className="finding-head">
                  <span className="finding-count" aria-hidden="true">{text(f.count)}</span>
                  <strong>{ruleName(f.rule_id, f.description)}</strong>
                  {typeof f.count === "number" && total > 0 && (
                    <span className="finding-share" data-section="share">{f.count} of {total} records</span>
                  )}
                </div>
                <MovementVisual finding={f} limits={limits} who={who} />
                <details className="why finding-details">
                  <summary>Details</summary>
                  {PLAIN[f.rule_id] && (
                    <div className="detail-plain" data-section="plain">
                      <p><span className="detail-label">What it means</span>{PLAIN[f.rule_id].means}</p>
                      <p><span className="detail-label">What to do</span>{PLAIN[f.rule_id].todo}</p>
                    </div>
                  )}
                  {(f.record_ids ?? []).length > 0 && (
                    <div className="detail-records">
                      <span className="detail-label">
                        Records{typeof f.count === "number" && f.count > (f.record_ids ?? []).length ? ` (first ${(f.record_ids ?? []).length} of ${f.count})` : ""}
                      </span>
                      <ul className="record-chips">
                        {(f.record_ids ?? []).map((id) => (
                          <li key={id} title={id}>{shortRef(id)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <InstanceTable finding={f} />
                  <p className="detail-foot">
                    Check {f.rule_id} · {ruleLabel(f.rule_version)} · {categoryWord(f.category)}
                    {f.explanation && <> · <span>{f.explanation}</span></>}
                  </p>
                </details>
              </article>
            ))
          )}
          {hits.length > 0 && clear.length > 0 && (
            <p className="clear-checks" data-section="clear-checks">
              ✓ Nothing found: {clear.map((f) => ruleName(f.rule_id, f.description)).join(" · ")}
            </p>
          )}
          {/* everything that qualifies the result stays one click away, folded at the bottom */}
          <details className="limits" data-section="how-checked">
            <summary>About these results</summary>
            <IndicatorDisclaimer />
            <ServerNotices meta={{ disclaimer: call.state.envelope.meta?.disclaimer }} />
            {data.notice && <p className="notice">Notice: {plainNotice(data.notice)}</p>}
            <ThresholdsPendingNotice />
            {Object.keys(asRecord(data.movement_defaults_used)).length > 0 && (
              <p className="notice" data-notice="movement-defaults-used">
                Default limits used for the movement checks (you left these empty):{" "}
                {Object.entries(asRecord(data.movement_defaults_used)).map(([k, v]) => `${text(v)} ${UNIT[k] ?? ""}`.trim() + ` (${k.replace(/_/g, " ")})`).join("; ")}.
                They are proposed values, not an approved standard.
              </p>
            )}
            {asArray<string>(data.movement_limitations).length > 0 && Object.keys(asRecord(data.movement_parameters)).length > 0 && (
              <section data-section="movement-limitations">
                <h4>Limits of the movement checks</h4>
                <ul>{asArray<string>(data.movement_limitations).map((l) => <li key={l}>{l}</li>)}</ul>
              </section>
            )}
            <RuleList caption="Checks that ran" rules={data.rules_evaluated} />
            <RuleList caption="Movement checks not run" rules={data.rules_pending} pending />
            <Generated meta={call.state.envelope.meta} />
          </details>
        </>
      )}
    </ScreenFrame>
  );
}
