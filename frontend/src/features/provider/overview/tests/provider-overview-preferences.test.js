import { afterEach, expect, it, vi } from "vitest";
import { validateReportingPeriod } from "../../../dashboard/utils/reporting-period.js";
import {
	dashboardStorageKey,
	overviewPreferences,
	readOverviewPreferences,
	writeOverviewPreferences,
} from "../utils/provider-overview-preferences.js";

const registry = {
	defaults: { kpi_ids: ["first"], chart_ids: ["trend"] },
	kpis: [{ id: "first" }, { id: "second" }],
	charts: [{ id: "trend" }],
	limits: { kpis: 2, charts: 1 },
};
const today = "2026-12-31";
afterEach(() => vi.unstubAllGlobals());

it("defaults, preserves empty lists and sanitizes order, duplicates and unknown IDs", () => {
	expect(overviewPreferences(null, registry, today)).toMatchObject({
		preset: "last-30",
		kpi_ids: ["first"],
		chart_ids: ["trend"],
	});
	expect(overviewPreferences({ kpi_ids: [], chart_ids: [] }, registry, today)).toMatchObject({
		kpi_ids: [],
		chart_ids: [],
	});
	expect(overviewPreferences({ kpi_ids: ["second", "unknown", "second", "first"] }, registry, today).kpi_ids).toEqual(
		["second", "first"],
	);
});

it("allows 366 Provider days while preserving the Admin 90-day default", () => {
	const custom = { date_from: "2025-12-31", date_to: today };
	expect(overviewPreferences({ preset: "custom", custom }, registry, today)).toMatchObject({
		preset: "custom",
		custom,
	});
	expect(validateReportingPeriod(custom, today)).toContain("90 days");
	expect(
		overviewPreferences({ preset: "custom", custom: { ...custom, date_from: "2025-12-30" } }, registry, today)
			.preset,
	).toBe("last-30");
});

it("isolates local storage by account and tolerates unavailable or malformed storage", () => {
	const data = new Map();
	vi.stubGlobal("localStorage", {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => data.set(key, value),
	});
	expect(writeOverviewPreferences(1, { kpi_ids: [] })).toBe(true);
	expect(readOverviewPreferences(1)).toEqual({ kpi_ids: [] });
	expect(readOverviewPreferences(2)).toBeNull();
	data.set(dashboardStorageKey(2), "{");
	expect(readOverviewPreferences(2)).toBeNull();
	vi.stubGlobal("localStorage", {
		getItem() {
			throw new Error();
		},
		setItem() {
			throw new Error();
		},
	});
	expect(writeOverviewPreferences(1, {})).toBe(false);
	expect(readOverviewPreferences(1)).toBeNull();
});
