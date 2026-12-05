import { expect, it } from "vitest";
import { overviewCsv } from "../utils/overview-csv";

it("exports selected scalar and chart rows, retaining zero, null, and safe text", () => {
	const report = {
		as_of: "2026-12-04T11:30:00Z",
		period: {
			date_from: "2026-12-04",
			date_to: "2026-12-04",
			timezone: "Asia/Amman",
			is_partial: true,
			previous: { date_from: "2026-12-03", date_to: "2026-12-03", is_partial: true },
		},
		kpis: {
			new_bookings: {
				scope: "period",
				state: "available",
				value: 0,
				comparison: { state: "available", value: 4 },
				drill_down: { filters: { private: "private-value" } },
			},
			hidden_metric: { state: "available", value: 40 },
		},
		charts: {
			heatmap: {
				scope: "period",
				series: [
					{
						metric_id: "new_bookings",
						state: "available",
						points: [
							{ key: '=HYPERLINK("bad")', weekday: 5, hour: 0, observed_seconds: 3600, value: 0 },
							{ key: "5-01", weekday: 5, hour: 1, observed_seconds: 0, value: null },
						],
					},
				],
			},
			unselected_chart: {},
		},
		kpi_trends: { trend_only: {} },
	};
	const csv = overviewCsv(report, { kpi_ids: ["new_bookings"], chart_widget_ids: ["heatmap"] });
	expect(csv).toContain(',5,0,3600,0,"available",');
	expect(csv).toContain(',5,1,0,,"unobserved",');
	expect(csv).toContain('"\'=HYPERLINK(""bad"")"');
	expect(csv).toContain('"previous",,,,,4,"available","2026-12-03"');
	for (const unwanted of ["private-value", "hidden_metric", "unselected_chart", "trend_only"]) {
		expect(csv).not.toContain(unwanted);
	}
});

it("exports the active Explorer once, including comparison dimensions, with or without a matching widget", () => {
	const explorer = "booking_creation_heatmap";
	const chart = {
		scope: "period",
		series: [
			{
				metric_id: "new_bookings",
				state: "available",
				points: [{ key: "2-09", weekday: 2, hour: 9, observed_seconds: 2400, value: 4 }],
				previous: {
					state: "available",
					points: [{ key: "1-09", weekday: 1, hour: 9, observed_seconds: 0, value: null }],
				},
			},
		],
	};
	const report = {
		period: {
			date_from: "2026-12-01",
			date_to: "2026-12-01",
			timezone: "Asia/Amman",
			is_partial: true,
			previous: { date_from: "2026-11-30", date_to: "2026-11-30", is_partial: true },
		},
		as_of: "2026-12-01T06:40:00Z",
		kpis: {},
		charts: { [explorer]: chart, ignored: chart },
	};
	const csv = overviewCsv(report, { kpi_ids: [], chart_widget_ids: [explorer] }, explorer);
	expect(csv).toBe(overviewCsv(report, { kpi_ids: [], chart_widget_ids: [] }, explorer));
	expect(csv.trim().split("\r\n")).toHaveLength(3);
	expect(csv).toContain('"previous","1-09",1,9,0,,"unobserved","2026-11-30"');
	expect(csv).not.toContain("ignored");
});
