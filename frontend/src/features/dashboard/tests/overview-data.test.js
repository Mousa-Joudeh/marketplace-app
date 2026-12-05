import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "@/services/api/client";
import {
	getKpiTrend,
	overviewDestination,
	overviewSelection,
	readOverviewReport,
	reportMatchesSelection,
	writeOverviewPreferences,
} from "../api/overview.api";

import { overviewCsv } from "../utils/overview-csv";

vi.mock("@/services/api/client", () => ({ request: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

const period = { date_from: "2026-12-01", date_to: "2026-12-04" };
const selection = { kpi_ids: ["new_bookings"], chart_widget_ids: ["new_bookings_trend"] };

describe("Executive Overview report", () => {
	it("requests the selected series and automatic KPI trends together", () => {
		const signal = new AbortController().signal;
		readOverviewReport(period, selection, signal);
		const [[url, options]] = request.mock.calls;
		const query = new URL(url, "https://example.test").searchParams;
		expect(query.getAll("kpi_ids[]")).toEqual(selection.kpi_ids);
		expect(query.getAll("chart_ids[]")).toEqual(selection.chart_widget_ids);
		expect(query.get("include_kpi_trends")).toBe("1");
		expect(options.signal).toBe(signal);
	});

	it("uses an existing widget series before the separate trend map", () => {
		const metric = { id: "new_bookings", trend_chart_id: "new_bookings_trend" };
		const series = { metric_id: metric.id, state: "available", points: [{ value: 0 }] };
		expect(getKpiTrend({ charts: { new_bookings_trend: { series: [series] } } }, metric)).toBe(series);
		expect(getKpiTrend({ kpi_trends: { new_bookings_trend: { series: [series] } } }, metric)).toBe(series);
		expect(
			getKpiTrend({ charts: { new_bookings_trend: { series: [{ ...series, state: "error" }] } } }, metric),
		).toBeNull();
	});

	it("rejects mismatched reporting dates and selections before export", () => {
		const report = {
			period: { ...period, timezone: "Asia/Amman" },
			as_of: "now",
			kpis: { new_bookings: {} },
			charts: { new_bookings_trend: {} },
		};
		expect(reportMatchesSelection(report, period, selection)).toBe(true);
		expect(reportMatchesSelection(report, { ...period, date_to: "2026-12-05" }, selection)).toBe(false);
		expect(reportMatchesSelection(report, period, { ...selection, chart_widget_ids: [] })).toBe(false);
	});

	it("preserves exact scalar filters through validated Admin navigation", () => {
		const destination = { path: "/bookings", filters: { created_before: "2026-12-04T10:00:00Z", invalid: {} } };
		expect(overviewDestination(destination, () => "/admin/bookings")).toEqual({
			pathname: "/admin/bookings",
			search: "?created_before=2026-12-04T10%3A00%3A00Z",
			hash: "",
		});
		expect(overviewDestination(destination, () => null)).toBeNull();
	});

	it("does not replay a stale preference write", async () => {
		request.mockRejectedValueOnce({ status: 409 });
		await expect(writeOverviewPreferences({ revision: 1 })).rejects.toMatchObject({ status: 409 });
		expect(request).toHaveBeenCalledTimes(1);
	});
});

describe("Featured display selection", () => {
	const ids = [
		"new_bookings",
		"ai_sessions",
		"pending_providers",
		"spaces_total",
		"services_total",
		"new_customer_accounts",
		"new_provider_profiles",
		"bookings_total",
	];
	const definitions = ids.map((id) => ({
		id,
		featured_eligible: ["new_bookings", "new_provider_profiles"].includes(id),
	}));
	const preferences = { kpi_ids: ids, chart_widget_ids: [], quick_action_ids: [], featured_kpi_id: null };

	it("keeps eight without Featured and preserves smaller selections", () => {
		expect(overviewSelection(preferences, definitions).kpi_ids).toEqual(ids);
		expect(
			overviewSelection({ ...preferences, kpi_ids: ids.slice(0, 4), featured_kpi_id: ids[0] }, definitions)
				.kpi_ids,
		).toEqual(ids.slice(0, 4));
		expect(overviewSelection({ ...preferences, featured_kpi_id: "pending_providers" }, definitions)).toEqual(
			preferences,
		);
	});

	it.each(["new_bookings", "new_provider_profiles"])(
		"shows six standards and keeps %s visible regardless of its saved position",
		(featured) => {
			const savedIds = [...ids.filter((id) => id !== featured), featured];
			const saved = { ...preferences, kpi_ids: savedIds, featured_kpi_id: featured };
			const visible = overviewSelection(saved, definitions);
			expect(visible.kpi_ids).toEqual([...savedIds.slice(0, 6), featured]);
			expect(visible.featured_kpi_id).toBe(featured);
			expect(saved.kpi_ids).toEqual(savedIds);
			expect(overviewSelection({ ...saved, featured_kpi_id: null }, definitions).kpi_ids).toEqual(savedIds);
		},
	);

	it("uses the same visible KPI IDs for Batch validation and CSV", () => {
		const visible = overviewSelection({ ...preferences, featured_kpi_id: ids[0] }, definitions);
		readOverviewReport(period, visible);
		const [[path]] = request.mock.calls;
		expect(new URL(path, "https://example.test").searchParams.getAll("kpi_ids[]")).toEqual(ids.slice(0, 7));
		const kpis = Object.fromEntries(visible.kpi_ids.map((id) => [id, { state: "available", value: 0 }]));
		const report = { period: { ...period, timezone: "Asia/Amman" }, as_of: "now", kpis, charts: {} };
		expect(reportMatchesSelection(report, period, visible)).toBe(true);
		expect(overviewCsv(report, visible)).toContain('"new_bookings"');
		expect(overviewCsv(report, visible)).not.toContain('"bookings_total"');
	});
});

it("requests the explorer independently of four widget slots and verifies the returned identity", () => {
	const explorer = "booking_creation_heatmap";
	const preferences = {
		...selection,
		chart_widget_ids: [
			"new_bookings_trend",
			"ai_sessions_trend",
			"ai_sessions_by_tool",
			"booking_status_distribution",
		],
	};
	readOverviewReport(period, preferences, undefined, explorer);
	const [[url]] = request.mock.calls;
	const query = new URL(url, "https://example.test").searchParams;
	expect(query.getAll("chart_ids[]")).toEqual(preferences.chart_widget_ids);
	expect(query.get("explorer_chart_id")).toBe(explorer);

	const charts = Object.fromEntries([...preferences.chart_widget_ids, explorer].map((id) => [id, {}]));
	const report = {
		...period,
		explorer_chart_id: explorer,
		as_of: "now",
		period: { ...period, timezone: "Asia/Amman" },
		kpis: { new_bookings: {} },
		charts,
	};
	expect(reportMatchesSelection(report, period, preferences, explorer)).toBe(true);
	expect(reportMatchesSelection(report, period, preferences, "marketplace_participation")).toBe(false);

	const shared = {
		...report,
		explorer_chart_id: "new_bookings_trend",
		charts: Object.fromEntries(preferences.chart_widget_ids.map((id) => [id, {}])),
	};
	expect(reportMatchesSelection(shared, period, preferences, "new_bookings_trend")).toBe(true);
});
