import { expect, it } from "vitest";
import {
	formatBookingValue,
	kpiPresentation,
	matchingReport,
	normalizeRegistry,
	providerChart,
} from "../utils/provider-overview-model.js";

it("preserves null, zero, snapshots and three JOD decimals", () => {
	const comparison = { previous_value: "0.000", percent_change: null };
	const bookingValue = kpiPresentation(
		{ id: "booking_value", unit: "JOD", supports_comparison: true },
		{ value: "1.234", comparison },
	);
	expect(bookingValue.reading).toMatchObject({ value: 1.234, comparison: null });
	expect(formatBookingValue(bookingValue.reading.value)).toMatch(/1[.,]234/);
	expect(kpiPresentation({ id: "average_rating", unit: "rating" }, { value: null }).reading.state).toBe(
		"not_applicable",
	);
	const pending = kpiPresentation({ id: "pending_bookings", unit: "count" }, { value: 0 });
	expect(pending.definition.scope).toBe("snapshot");
	expect(pending.reading).toMatchObject({ state: "available", value: 0, comparison: null });
});

it("validates the returned selection while allowing API defaults for an omitted empty list", () => {
	expect(normalizeRegistry({ kpis: { booking_value: { label: "Booking Value" } }, charts: {} }).kpis).toEqual([
		{ id: "booking_value", label: "Booking Value" },
	]);
	const report = {
		period: { from: "2026-11-01", until: "2026-11-30" },
		timezone: "Asia/Amman",
		kpis: [{ id: "booking_value" }],
		charts: [{ id: "booking_status" }],
	};
	const period = { date_from: report.period.from, date_to: report.period.until };
	expect(matchingReport(report, period, { kpi_ids: ["booking_value"], chart_ids: [] })).toBe(true);
	expect(matchingReport(report, period, { kpi_ids: ["booking_value"], chart_ids: ["rating_distribution"] })).toBe(
		false,
	);
	expect(matchingReport(report, { ...period, date_to: "2026-12-01" }, { kpi_ids: [], chart_ids: [] })).toBe(false);
});

it("pairs weekly comparisons by bucket and retains actual date ranges", () => {
	const chart = providerChart(
		{ id: "booking_value_trend", unit: "JOD", supports_comparison: true },
		{
			data: { points: [{ from: "2026-11-01", until: "2026-11-07", value: "6.999" }] },
			comparison: { points: [{ from: "2026-10-02", until: "2026-10-08", value: "0.000" }] },
		},
	);
	expect(chart.type).toBe("area");
	expect(chart.model.rows[0]).toMatchObject({
		current: 6.999,
		previous: 0,
		points: { previous: { range: "2026-10-02 – 2026-10-08" } },
	});
});

it("joins categorical comparisons by rating and omits unsupported status comparisons", () => {
	const current = {
		points: [
			{ rating: 5, count: 2 },
			{ rating: 4, count: 0 },
		],
	};
	const previous = {
		points: [
			{ rating: 4, count: 3 },
			{ rating: 5, count: 1 },
		],
	};
	const rating = providerChart(
		{ id: "rating_distribution", supports_comparison: true },
		{ data: current, comparison: previous },
	);
	expect(rating.model.rows[0]).toMatchObject({ id: 5, current: 2, previous: 1 });
	const statusData = { points: [{ status: "pending", count: 0 }] };
	expect(
		providerChart({ id: "booking_status" }, { data: statusData, comparison: statusData }).model.entries,
	).toHaveLength(1);
});
