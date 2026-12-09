import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { envelope, LOCATION_META, mockApi } from "../../test/cdr-location/mockApi";
import { segmentCollection } from "../../components/cdr-location/map/MapShell";
import { AnomaliesScreen } from "./AnomaliesScreen";

afterEach(cleanup);

const LA01 = {
  rule_id: "LA-01", rule_version: "d3-location-v1", category: "movement", description: "Impossible travel", count: 2,
  record_ids: ["REC-76", "REC-77"], explanation: "Moved farther than possible.",
  instances: [{
    entity_index: 0, distance_km: 25.2, delta_seconds: 240, implied_speed_kmh: 378, record_ids: ["REC-76", "REC-77"],
    from: { site_name: "LB Nagar (H08, test)", time: "2026-11-20T15:00:00+05:30", latitude: 17.3297, longitude: 78.556 },
    to: { site_name: "Gachibowli (H03, test)", time: "2026-11-20T15:04:00+05:30", latitude: 17.4401, longitude: 78.3489 },
  }],
};
const DQ05 = { rule_id: "DQ-05", category: "data_quality", description: "Two events at exactly the same time located at different sites", count: 2, record_ids: ["REC-53", "REC-54"] };
const LA02_NONE = { rule_id: "LA-02", category: "movement", description: "Rapid tower change", count: 0, record_ids: [] };
const DATA = {
  findings: [DQ05, LA01, LA02_NONE],
  rules_evaluated: { "DQ-05": DQ05.description, "LA-01": "Impossible travel", "LA-02": "Rapid tower change" },
  rules_pending: { "LA-03": "Same number in two places at once" },
  records_considered: 32,
  partial: false,
  movement_parameters: { max_speed_kmh: 120, min_distance_km: 3, rapid_change_window_seconds: 300 },
  movement_defaults_used: {},
};

async function run(data: object) {
  const api = mockApi([{ match: /./, method: "POST", body: envelope(data, LOCATION_META) }]);
  const view = render(<AnomaliesScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
  fireEvent.click(screen.getByRole("button", { name: "Run anomaly checks" }));
  await screen.findByText("Moved farther than possible.");
  return view.container;
}

describe("map lines between two records", () => {
  it("draws one straight line per pair, longitude first, and skips bad or zero-length pairs", () => {
    const data = segmentCollection([
      [[17.3297, 78.556], [17.4401, 78.3489]],
      [[17.1, 78.1], [17.1, 78.1]],
      [[Number.NaN, 78], [17, 78]],
    ]) as { features: Array<{ geometry: { coordinates: number[][] } }> };
    expect(data.features).toHaveLength(1);
    expect(data.features[0].geometry.coordinates).toEqual([[78.556, 17.3297], [78.3489, 17.4401]]);
  });
});

describe("Location anomalies – visual result", () => {
  it("shows one tile per check: found, nothing found and not run", async () => {
    const c = await run(DATA);
    const tile = (id: string) => c.querySelector(`[data-tile='${id}']`) as HTMLElement;
    expect(tile("LA-01").className).toContain("tile-hit");
    expect(tile("LA-01").className).toContain("tile-movement");
    expect(tile("LA-01").querySelector("a")?.getAttribute("href")).toBe("#finding-LA-01");
    expect(tile("DQ-05").className).toContain("tile-quality");
    expect(tile("LA-02").className).toContain("tile-clear");
    expect(tile("LA-02").textContent).toContain("Nothing found");
    expect(tile("LA-03")).toBeNull(); // not run: one short hint instead of a tile
    expect(c.querySelector("[data-section='pending-hint']")).not.toBeNull();
    expect(c.querySelector("[data-section='anomaly-summary']")?.textContent).toBe("32 records checked · 2 problems found");
  });

  it("shows the share of records, the map and one journey with the speed against the limit", async () => {
    const c = await run(DATA);
    expect(c.querySelector("article[data-rule='DQ-05'] [data-section='share']")?.textContent).toBe("2 of 32 records");
    const map = c.querySelector("[data-viz='anomaly-map']") as HTMLElement; // the real map (MapShell): 2 sites, 1 line
    expect(map.getAttribute("data-sites")).toBe("2");
    expect(map.getAttribute("data-segments")).toBe("1");
    const journey = c.querySelector("[data-viz='journey']") as HTMLElement;
    expect(journey.textContent).toContain("LB Nagar (H08, test)");
    expect(journey.textContent).toContain("Gachibowli (H03, test)");
    expect(journey.textContent).toContain("25.2 km in 4 min");
    expect(journey.textContent).toContain("≈ 378 km/h");
    expect(journey.textContent).toContain("limit 120 km/h");
    expect(journey.querySelector("[data-gauge='LA-01'] .bar-movement")).not.toBeNull(); // above the limit
  });

  it("folds the explanation and table under 'Details', lists the checks that found nothing in one line, not as empty cards", async () => {
    const c = await run(DATA);
    const card = c.querySelector("article[data-rule='LA-01']") as HTMLElement;
    expect(card.querySelector(":scope > details.why")?.textContent).toContain("Moved farther than possible.");
    expect(c.querySelector("details.as-table [data-section='instances-LA-01']")?.textContent).toContain("378 km/h");
    expect(c.querySelector("article[data-rule='LA-02']")).toBeNull();
    expect(c.querySelector("[data-section='clear-checks']")?.textContent).toContain("Rapid tower change");
    expect(c.querySelector("[data-section='how-checked'] [data-notice='indicator']")).not.toBeNull(); // folded, still there
    const labels = Array.from(c.querySelectorAll("th, dt, .chip, .tile-kind")).map((n) => n.textContent ?? "");
    expect(labels.some((h) => /severity|confidence|score/i.test(h))).toBe(false);
  });

  it("explains each finding in plain words and shows short record ids", async () => {
    const c = await run(DATA);
    const card = c.querySelector("article[data-rule='DQ-05']") as HTMLElement;
    expect(card.querySelector("strong")?.textContent).toBe("Same time, two places");
    expect(card.querySelector("[data-section='plain']")?.textContent).toMatch(/What it means.*two different towers.*What to do/);
    expect(Array.from(card.querySelectorAll(".record-chips li")).map((li) => li.textContent)).toEqual(["REC-53", "REC-54"]);
    expect(card.querySelector(".detail-foot")?.textContent).toContain("DQ-05");
  });

  it("suggests own limits when the movement checks ran on the defaults and found nothing", async () => {
    const api = mockApi([{ match: /./, method: "POST", body: envelope({ ...DATA, findings: [DQ05, LA02_NONE], movement_defaults_used: { max_speed_kmh: 900 } }, LOCATION_META) }]);
    const { container } = render(<AnomaliesScreen caseId="SAMPLE-CASE-001" fetchImpl={api.fetchImpl} />);
    fireEvent.click(screen.getByRole("button", { name: "Add identifier" }));
    fireEvent.change(screen.getByLabelText("Identifier 1"), { target: { value: "919900001002" } });
    fireEvent.click(screen.getByRole("button", { name: "Run anomaly checks" }));
    await waitFor(() => expect(container.querySelector("[data-notice='movement-defaults-hint']")).not.toBeNull());
  });
});
