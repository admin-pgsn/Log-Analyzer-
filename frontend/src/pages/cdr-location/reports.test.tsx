import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { envelope, errorBody, expectIdentifiersOnlyInBody, fillIdentifiers, IDENTIFIERS, mockApi } from "../../test/cdr-location/mockApi";
import { ReportsScreen } from "./ReportsScreen";

const REPORT_ID = "33333333-4444-4555-8666-777777777777";
const DISCLAIMER =
  "DEVELOPMENT REPORT - generated from SYNTHETIC/development data sources. Not an official or certified forensic report.";
const REPORT = {
  report_id: REPORT_ID,
  case_id: "SAMPLE-CASE-001",
  format: "pdf",
  status: "available",
  created_by: "analyst-1",
  created_at: "2026-11-08T09:00:00+00:00",
  content_sha256: "ab".repeat(32),
  size_bytes: 2048,
  certified: false,
  disclaimer: DISCLAIMER,
};
const LIST = /^\/api\/cdr\/cases\/SAMPLE-CASE-001\/reports$/;

afterEach(cleanup);

describe("ReportsScreen", () => {
  it("loads the history with a loading state without the not-certified notice", async () => {
    const api = mockApi([{ match: LIST, method: "GET", pending: true }]);
    const { container } = render(<ReportsScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    expect(await screen.findByText("Loading…")).toBeTruthy();
    expect(container.querySelector("[data-notice='not-certified']")).toBeNull();
  });

  it("lists the reports as the IPDR Exports list: who, format and the approval in words", async () => {
    const api = mockApi([
      {
        match: LIST,
        method: "GET",
        body: envelope([
          { ...REPORT, created_by: "krishna", approval_status: "approved", decided_by: "sushanth" },
          { ...REPORT, report_id: "33333333-4444-4555-8666-777777777778", format: "xlsx", approval_status: "rejected", decided_by: "admin", decision_reason: "Wrong period" },
          { ...REPORT, report_id: "33333333-4444-4555-8666-777777777779", approval_status: "pending" },
          { ...REPORT, report_id: "33333333-4444-4555-8666-77777777777a", approval_status: null },
        ]),
      },
    ]);
    const { container } = render(<ReportsScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    expect(await screen.findByText("Approved by sushanth")).toBeTruthy();
    expect(screen.getByText("Rejected: Wrong period (by admin)")).toBeTruthy();
    expect(screen.getByText("Waiting for approval")).toBeTruthy();
    expect(screen.getByText("Approved")).toBeTruthy();
    expect(screen.getByText("krishna")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Export with justification…" })).toBeNull();
    expect(container.textContent).not.toContain("SHA-256");
  });

  it("empty, 401 and 403 states", async () => {
    let api = mockApi([{ match: LIST, body: envelope([]) }]);
    render(<ReportsScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    expect(await screen.findByText("No reports have been created for this case.")).toBeTruthy();
    cleanup();
    api = mockApi([{ match: LIST, status: 401, body: errorBody("UNAUTHENTICATED") }]);
    render(<ReportsScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    expect(await screen.findByText(/Session unavailable – platform session contract pending/)).toBeTruthy();
    cleanup();
    api = mockApi([{ match: LIST, status: 403, body: errorBody("FORBIDDEN") }]);
    render(<ReportsScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    expect(await screen.findByText("Not permitted.")).toBeTruthy();
  });

  it("creates a report: identifiers only in the POST body; shows certified no + disclaimer", async () => {
    const api = mockApi([
      { match: LIST, method: "POST", status: 201, body: envelope(REPORT, { disclaimer: DISCLAIMER }) },
      { match: LIST, method: "GET", body: envelope([]) },
    ]);
    render(<ReportsScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    await screen.findByText("No reports have been created for this case.");
    fireEvent.change(screen.getByLabelText("Format"), { target: { value: "xlsx" } });
    fillIdentifiers([IDENTIFIERS[0], IDENTIFIERS[1]]);
    fireEvent.change(screen.getByLabelText(/^From/), { target: { value: "2026-01-01T08:00" } });
    fireEvent.change(screen.getByLabelText(/^To/), { target: { value: "2026-01-02T18:30" } });
    fireEvent.change(screen.getByLabelText(/Why is this report needed/), { target: { value: "Weekly review of the case" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText(/Report created \(HTTP 201\)/)).toBeTruthy();
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
    const post = api.calls.find((c) => c.method === "POST");
    const body = JSON.parse(post?.body ?? "{}");
    expect(body.format).toBe("xlsx");
    expect(body.title).toBeUndefined();
    expect(body.window_seconds).toBeUndefined();
    expect(body.justification).toBe("Weekly review of the case");
    expect(body.time_from).toMatch(/^2026-01-01T08:00:00[+-]\d{2}:\d{2}$/);
    expect(body.time_to).toMatch(/^2026-01-02T18:30:59[+-]\d{2}:\d{2}$/);
    expectIdentifiersOnlyInBody(api.calls, [IDENTIFIERS[0], IDENTIFIERS[1]]);
    // History is reloaded after creation.
    await waitFor(() => expect(api.calls.filter((c) => c.method === "GET").length).toBe(2));
  });

});
