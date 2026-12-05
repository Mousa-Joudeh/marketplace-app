import { describe, expect, it } from "vitest";
import { buildChartModel, supportedChartTypes } from "../utils/overview-chart-model";

const point = (key, value) => ({ key, value, drill_down: null });
const available = (points) => ({ state: "available", points });
const series = (metric_id, points, previous = null) => ({
	metric_id,
	label: metric_id,
	...available(points),
	previous,
});

describe("Overview chart presentation", () => {
	it.each([
		"new_bookings_trend",
		"customer_growth_trend",
		"provider_growth_trend",
		"ai_sessions_trend",
		"ai_user_adoption_trend",
	])("aligns equivalent dates and retains raw readings for %s", (id) => {
		const definition = { id, group_by: "date", compatible_chart_types: ["line", "column"] };
		const chart = {
			series: [
				series(
					"metric",
					[point("2026-12-01", 0), point("2026-12-02", 8)],
					available([point("2026-11-29", 4), point("2026-11-30", 1)]),
				),
			],
		};
		const model = buildChartModel(definition, chart);
		expect(model.types).toEqual(["line", "column", "area"]);
		expect(model.total).toBe(8);
		expect(model.previousTotal).toBe(5);
		expect(model.rows[0].series_0_current).toBe(0);
		expect(model.rows[0].points.series_0_previous.key).toBe("2026-11-29");
		expect(model.insight).toBeNull();
	});

	it.each(["ai_sessions_by_tool", "booking_status_distribution"])(
		"uses composition choices only for parts of a whole: %s",
		(id) => {
			const model = buildChartModel(
				{ id, group_by: "status", compatible_chart_types: ["horizontal_bar"] },
				{
					series: [series("total", [point("confirmed", 7), point("pending", 3)])],
				},
			);
			expect(model.types).toEqual(["horizontal_bar", "donut", "pie"]);
			expect(model.total).toBe(10);
			expect(model.insight).toBe("Confirmed accounts for 70% of the current total.");
		},
	);

	it("projects supply series into categories without counting the labels as values", () => {
		const model = buildChartModel(
			{
				id: "marketplace_supply_distribution",
				group_by: "metric_id",
				compatible_chart_types: ["horizontal_bar"],
			},
			{
				series: [series("Spaces", [point("spaces", 2)]), series("Packages", [point("packages", 3)], null)],
			},
		);
		expect(model.total).toBe(5);
		expect(model.rows.map((row) => row.label)).toEqual(["Spaces", "Packages"]);
		expect(model.entries).toHaveLength(1);
	});

	it("does not combine distinct Marketplace Participation populations", () => {
		const definition = { id: "marketplace_participation", group_by: "metric_id", compatible_chart_types: ["bar"] };
		const model = buildChartModel(definition, {
			series: [
				series("Customers", [point("customers", 20)], available([point("customers", 10)])),
				series("Providers", [point("providers", 4)]),
			],
		});
		expect(model.types).toEqual(["bar"]);
		expect(model.total).toBeNull();
		expect(model.previousTotal).toBeNull();
		expect(model.rows[1].bucket_previous).toBeUndefined();
	});

	it("keeps failed sections visible without converting unavailable points into zero", () => {
		const definition = { id: "ai_sessions_trend", group_by: "date", compatible_chart_types: ["line"] };
		const model = buildChartModel(definition, {
			series: [
				series("metric", [point("2026-12-01", null), point("2026-12-02", 0)], { state: "error", points: null }),
			],
		});
		expect(model.rows[0].series_0_current).toBeNull();
		expect(model.rows[1].series_0_current).toBe(0);
		expect(model.total).toBeNull();
		expect(model.hasData).toBe(true);
		expect(model.partialData).toBe(true);
	});

	it("preserves heatmap observed zero, incomplete coverage, and unobserved cells", () => {
		const observed = { weekday: 1, hour: 0, observed_seconds: 750, value: 0 };
		const unseen = { weekday: 1, hour: 1, observed_seconds: 0, value: null };
		const previous = { weekday: 7, hour: 1, observed_seconds: 3600, value: 5 };
		const definition = {
			id: "booking_creation_heatmap",
			group_by: ["weekday", "hour"],
			compatible_chart_types: ["heatmap"],
		};
		const model = buildChartModel(definition, {
			series: [series("new_bookings", [observed, unseen], available([previous]))],
		});
		expect(model.types).toEqual(["heatmap"]);
		expect(model.heatmap).toEqual({ current: [observed, unseen], previous: [previous] });
		expect(model.total).toBe(0);
		expect(model.previousTotal).toBe(5);
		expect(model.partialData).toBe(false);
	});

	it("omits a highest-category claim for tied totals or partial composition", () => {
		const definition = { id: "ai_sessions_by_tool", compatible_chart_types: ["horizontal_bar"] };
		expect(
			buildChartModel(definition, { series: [series("x", [point("one", 3), point("two", 3)])] }).insight,
		).toBeNull();
		expect(
			buildChartModel(definition, { series: [series("x", [point("one", null), point("two", 3)])] }).insight,
		).toBeNull();
		expect(supportedChartTypes(definition, { compatible_chart_types: ["horizontal_bar", "undefined"] })).toEqual([
			"horizontal_bar",
			"donut",
			"pie",
		]);
	});
});
