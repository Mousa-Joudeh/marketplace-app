import { overviewChartIds } from "./overview-chart-model";

const columns = [
	"item_type",
	"item_id",
	"metric_id",
	"scope",
	"period",
	"bucket",
	"weekday",
	"hour",
	"observed_seconds",
	"value",
	"state",
	"date_from",
	"date_to",
	"timezone",
	"as_of",
	"partial",
];

function cell(value) {
	if (value == null) return "";
	if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
	if (typeof value === "boolean") return String(value);
	const text = String(value);
	let start = 0;
	while (start < text.length && text.charCodeAt(start) <= 32) start++;
	const formula = /^[=+\-@＝＋－＠]/.test(text.slice(start)) || /^[\t\r\n]/.test(text);
	const safe = formula ? "'" + text : text;
	return '"' + safe.replaceAll('"', '""') + '"';
}

export function overviewCsv(report, preferences, explorer) {
	const rows = [columns];
	function add(type, id, metric, scope, period, reading, point = null) {
		const dates = period === "previous" ? report.period.previous : report.period;
		const state = point?.observed_seconds === 0 ? "unobserved" : reading.state;
		rows.push([
			type,
			id,
			metric,
			scope,
			period,
			point?.key,
			point?.weekday,
			point?.hour,
			point?.observed_seconds,
			point ? point.value : reading.value,
			state,
			dates?.date_from,
			dates?.date_to,
			report.period.timezone,
			report.as_of,
			dates?.is_partial,
		]);
	}

	for (const id of preferences.kpi_ids) {
		const kpi = report.kpis[id];
		if (!kpi) continue;
		add("kpi", id, id, kpi.scope, "current", kpi);
		if (kpi.comparison) add("kpi", id, id, kpi.scope, "previous", kpi.comparison);
	}
	for (const id of overviewChartIds(preferences, explorer)) {
		const chart = report.charts[id];
		if (!chart) continue;
		if (!chart.series?.length) add("chart", id, null, chart.scope, "current", chart);
		for (const series of chart.series ?? []) {
			for (const [period, reading] of [
				["current", series],
				["previous", series.previous],
			]) {
				if (!reading) continue;
				if (!reading.points?.length) add("chart", id, series.metric_id, chart.scope, period, reading);
				for (const point of reading.points ?? [])
					add("chart", id, series.metric_id, chart.scope, period, reading, point);
			}
		}
	}
	return rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function downloadOverviewCsv(report, preferences, explorer) {
	const blob = new Blob([overviewCsv(report, preferences, explorer)], { type: "text/csv;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = "marketplace-overview-" + report.period.date_from + "-to-" + report.period.date_to + ".csv";
	document.body.append(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
