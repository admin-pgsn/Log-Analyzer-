/**
 * D3-10 Reports: POST /cases/{case}/reports (201) and GET /cases/{case}/reports. The history is the same simple Exports list
 * as IPDR's (created, by, format, approval status, 2026-12-22): reports are approved, then downloaded from Report approvals.
 * Reports are NOT certified (DR-15).
 */
import { useCallback, useEffect, useId, useState } from "react";

import type { FetchLike } from "../../api/cdr-location/client";
import { casePrefix, seg } from "../../api/cdr-location/request";
import { useApiCall } from "../../api/cdr-location/useApiCall";
import { CallStatus, EmptyState, FormProblem } from "../../components/cdr-location/ApiStatus";
import { useActiveNumbers } from "../../components/cdr-location/activeNumbers";
import { asArray, eventTime, text } from "../../components/cdr-location/format";
import { EntityFields, PeriodFields, SafeForm, entityBody, entityProblem, newEntity, periodBody, recentPeriod, type EntityDraft, type PeriodDraft } from "../../components/cdr-location/forms";
import { ServerNotices } from "../../components/cdr-location/Notices";
import { ScreenFrame } from "./common";

const REPORT_TIMEOUT_MS = 60_000;

type Report = {
  report_id: string;
  case_id?: string;
  format?: string;
  status?: string;
  created_by?: string;
  created_at?: string;
  content_sha256?: string | null;
  size_bytes?: number | null;
  certified?: boolean;
  disclaimer?: string;
  // Report approvals: pending / approved / rejected / deleted; null for a report made before approvals (downloadable).
  approval_status?: string | null;
  decided_by?: string | null;
  decision_reason?: string | null;
  file_name?: string;
};

const MIN_WHY = 10;
const WAITING_TEXT = "Waiting for approval: once approved, download it from Report approvals.";

export function NotCertifiedNotice() {
  return (
    <p className="notice notice-warning" data-notice="not-certified">
      NOT CERTIFIED: these are development reports, not official or certified forensic reports (no approval or signature
      process exists). Indicators in them need analyst review; they are not proof.
    </p>
  );
}

export function reportContentPath(caseId: string, reportId: string): string {
  return `${casePrefix(caseId)}/reports/${seg(reportId)}/content`;
}

function CreateForm({ caseId, fetchImpl, onCreated }: { caseId: string; fetchImpl?: FetchLike; onCreated: () => void }) {
  const id = useId();
  const create = useApiCall<Report>(fetchImpl, REPORT_TIMEOUT_MS);
  const [format, setFormat] = useState<"pdf" | "xlsx">("pdf");
  const [entities, setEntities] = useState<EntityDraft[]>([newEntity()]);
  const [period, setPeriod] = useState<PeriodDraft>(() => recentPeriod(365)); // the last 12 months until changed
  const active = useActiveNumbers(caseId);
  const [windowSeconds, setWindowSeconds] = useState("");
  const [title, setTitle] = useState("");
  const [why, setWhy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    const p = periodBody(period);
    let problemText = !p.ok ? p.problem : entityProblem(entities, 1, 10);
    const n = Number(windowSeconds);
    if (!problemText && windowSeconds.trim() !== "" && !(Number.isInteger(n) && n >= 1 && n <= 86_400)) {
      problemText = "The optional co-location window must be 1–86400 seconds.";
    }
    if (!problemText && title.length > 200) problemText = "The title is longer than 200 characters.";
    if (!problemText && why.trim().length < MIN_WHY) problemText = `Say why the report is needed (at least ${MIN_WHY} characters): the approver sees it.`;
    setProblem(problemText);
    if (!p.ok || problemText) return;
    const result = await create.run({
      method: "POST",
      path: `${casePrefix(caseId)}/reports`,
      body: {
        format,
        entities: entityBody(entities),
        time_from: p.time_from,
        time_to: p.time_to,
        ...(windowSeconds.trim() !== "" ? { window_seconds: n } : {}),
        ...(title.trim() ? { title: title.trim() } : {}),
        justification: why.trim(),
      },
    });
    if (result.status === "success") {
      setWhy("");
      onCreated();
    }
  };

  return (
    <SafeForm label="Create report" onSubmit={() => void submit()}>
      <div className="field">
        <label htmlFor={`${id}-f`}>Format</label>
        <select id={`${id}-f`} value={format} onChange={(e) => setFormat(e.target.value as "pdf" | "xlsx")}>
          <option value="pdf">PDF – to read or print</option>
          <option value="xlsx">Excel – to analyse</option>
        </select>
      </div>
      <EntityFields entities={entities} onChange={setEntities} min={1} max={10} legend="Number or device" suggestions={active} />
      <PeriodFields period={period} onChange={setPeriod} />
      <details className="more-filters" data-section="more-options">
        <summary>More options</summary>
        <label htmlFor={`${id}-w`}>Co-location window in seconds (optional)</label>
        <input id={`${id}-w`} type="number" min={1} max={86400} value={windowSeconds} onChange={(e) => setWindowSeconds(e.target.value)} />
        <label htmlFor={`${id}-t`}>Title (optional)</label>
        <input id={`${id}-t`} type="text" maxLength={200} autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} />
      </details>
      <div className="field">
        <label htmlFor={`${id}-why`}>Why is this report needed? (the approver sees this)</label>
        <textarea id={`${id}-why`} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} />
      </div>
      <FormProblem problem={problem} />
      <button type="submit">Create and send for approval</button>
      <CallStatus state={create.state} label="Creating report…" />
      {create.state.status === "success" && (
        <div role="status" className="success">
          <p>
            Report created (HTTP {create.state.httpStatus}): {text(create.state.envelope.data.report_id)} · certified:{" "}
            {create.state.envelope.data.certified === true ? "yes" : "no"}
          </p>
          {create.state.envelope.data.approval_status && (
            <p data-approval={create.state.envelope.data.approval_status}>
              {create.state.envelope.data.approval_status === "approved"
                ? "Approved: download it from Report approvals or from the history below."
                : WAITING_TEXT}
            </p>
          )}
          <ServerNotices meta={create.state.envelope.meta} />
        </div>
      )}
    </SafeForm>
  );
}


/** "IST" (the viewer's zone), for the Created column as in the IPDR Exports list. */
function zoneLabel(): string {
  return new Intl.DateTimeFormat("en-IN", { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** The status in words, as in the IPDR Exports list (a report made before approvals counts as approved). */
export function approvalText(r: Report): string {
  if (r.approval_status === "pending") return "Waiting for approval";
  if (r.approval_status === "rejected") return `Rejected${r.decision_reason ? `: ${r.decision_reason}` : ""}${r.decided_by ? ` (by ${r.decided_by})` : ""}`;
  return r.decided_by ? `Approved by ${r.decided_by}` : "Approved";
}

export function ReportsScreen({ caseId, fetchImpl }: { caseId: string; fetchImpl?: FetchLike }) {
  const list = useApiCall<Report[]>(fetchImpl);
  const { run } = list;
  const load = useCallback(() => {
    void run({ method: "GET", path: `${casePrefix(caseId)}/reports` });
  }, [caseId, run]);
  useEffect(load, [load]);

  const reports = list.state.status === "success" ? asArray<Report>(list.state.envelope.data) : null;
  const zone = zoneLabel();

  return (
    <ScreenFrame view="reports" caseId={caseId} title="Reports">
      <NotCertifiedNotice />
      <section className="panel" aria-labelledby="report-create-h">
        <h3 id="report-create-h">Create a report</h3>
        <CreateForm caseId={caseId} fetchImpl={fetchImpl} onCreated={load} />
      </section>
      <section className="panel" aria-labelledby="report-history-h">
        <div className="section-head">
          <h3 id="report-history-h">Exports for {caseId}</h3>
          <button type="button" onClick={load}>
            Refresh
          </button>
        </div>
        <CallStatus state={list.state} />
        {reports && reports.length === 0 && <EmptyState>No reports have been created for this case.</EmptyState>}
        {reports && reports.length > 0 && (
          <div className="table-scroll"><table className="data-table" data-section="report-history">
            <thead>
              <tr>
                <th>Created{zone ? ` (${zone})` : ""}</th>
                <th>By</th>
                <th>Format</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.report_id}>
                  <td className="nowrap">{eventTime(r.created_at)}</td>
                  <td>{text(r.created_by)}</td>
                  <td>{r.format === "xlsx" ? "Excel" : "PDF"}</td>
                  <td data-approval={r.approval_status ?? ""}>{approvalText(r)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
    </ScreenFrame>
  );
}
