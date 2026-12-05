const distributions = new Set([
	"booking_status_distribution",
	"ai_sessions_by_tool",
	"marketplace_supply_distribution",
]);
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const colors = ["var(--primary)", "var(--chart-4)", "var(--chart-5)", "var(--chart-2)", "var(--muted-foreground)"];

export const chartTypeLabels = {
	area: "Area",
	line: "Line",
	column: "Column",
	horizontal_bar: "Horizontal bar",
	bar: "Grouped bar",
	donut: "Donut",
	pie: "Pie",
	heatmap: "Heatmap",
};

export function overviewChartIds(preferences, explorer) {
	return [...new Set([...preferences.chart_widget_ids, ...(explorer ? [explorer] : [])])];
}

export function supportedChartTypes(definition, chart) {
	const supported = (chart?.compatible_chart_types ?? definition.compatible_chart_types ?? []).filter((type) =>
		Object.hasOwn(chartTypeLabels, type),
	);
	if (definition.group_by === "date" && supported.includes("line")) return [...supported, "area"];
	if (distributions.has(definition.id) && supported.includes("horizontal_bar")) return [...supported, "donut", "pie"];
	return supported;
}

export function chartLabel(key) {
	if (key == null || key === "") return "Unspecified";
	const value = String(key);
	return value.replace(/[_-]+/g, " ").replace(/^./, (first) => first.toUpperCase());
}

export function formatChartValue(value) {
	return Number.isFinite(value) ? number.format(value) : "—";
}

export function formatChartDate(date) {
	if (!datePattern.test(date ?? "")) return chartLabel(date);
	const parsed = new Date(date + "T00:00:00Z");
	return Number.isNaN(parsed.getTime()) ? date : shortDate.format(parsed);
}

export function pointLabel(point, isDate) {
	return isDate ? formatChartDate(point?.key) : chartLabel(point?.key);
}

function heatmapTotal(reading) {
	if (reading?.state !== "available" || !reading.points?.length) return null;
	const observed = reading.points.filter((point) => point.observed_seconds > 0);
	return observed.length && observed.every(({ value }) => Number.isFinite(value))
		? observed.reduce((sum, point) => sum + point.value, 0)
		: null;
}

export function buildChartModel(definition, chart) {
	const isDate = definition.group_by === "date";
	const metricGroups = definition.group_by === "metric_id";
	const isHeatmap = definition.id === "booking_creation_heatmap";
	const additive = isDate || distributions.has(definition.id);
	const sources = chart?.series ?? [];
	const types = supportedChartTypes(definition, chart);
	const entries = [];
	const rows = new Map();
	const failed = [];

	if (isHeatmap) {
		const current = sources[0];
		const previous = current?.previous;
		return {
			types,
			isDate,
			isHeatmap,
			heatmap: {
				current: current?.state === "available" ? (current.points ?? []) : [],
				previous: previous?.state === "available" ? (previous.points ?? []) : [],
			},
			total: heatmapTotal(current),
			previousTotal: heatmapTotal(previous),
			hasData: [current, previous].some((reading) => reading?.state === "available" && reading.points?.length),
			partialData: [current, previous].some((reading) => reading && reading.state !== "available"),
		};
	}

	for (const [index, source] of sources.entries()) {
		for (const [period, reading] of [
			["current", source],
			["previous", source.previous],
		]) {
			if (!reading) continue;
			if (reading.state !== "available") {
				failed.push(period);
				continue;
			}
			const key = (metricGroups ? "bucket" : "series_" + index) + "_" + period;
			if (!entries.some((item) => item.key === key)) {
				const periodLabel = period === "current" ? "Current" : "Previous";
				entries.push({
					key,
					period,
					label: metricGroups || sources.length < 2 ? periodLabel : source.label + " · " + periodLabel,
					color: period === "previous" ? colors[4] : colors[index % (colors.length - 1)],
				});
			}
			for (const [pointIndex, point] of (reading.points ?? []).entries()) {
				const id = isDate ? pointIndex : metricGroups ? source.metric_id : point.key;
				const label = metricGroups ? source.label : chartLabel(point.key);
				const row = rows.get(id) ?? { id, label, points: {} };
				const value = Number.isFinite(point.value) ? point.value : null;
				row[key] = value;
				row.points[key] = point;
				if (isDate && (period === "current" || !row.date)) {
					row.date = point.key;
					row.label = formatChartDate(point.key);
				}
				rows.set(id, row);
			}
		}
	}

	const data = [...rows.values()];
	if (isDate) data.sort((left, right) => left.id - right.id);
	const valuesFor = (row, period) =>
		entries
			.filter((entry) => entry.period === period && Object.hasOwn(row, entry.key))
			.map((entry) => row[entry.key]);
	const sum = (period) => {
		if (!additive || failed.includes(period)) return null;
		const values = data.flatMap((row) => valuesFor(row, period));
		return values.length > 0 && values.every(Number.isFinite)
			? values.reduce((total, value) => total + value, 0)
			: null;
	};
	const total = sum("current");
	const previousTotal = sum("previous");
	const shares = data.flatMap((row, index) => {
		const values = valuesFor(row, "current");
		return values.length === 1 && Number.isFinite(values[0]) && values[0] >= 0
			? [{ ...row, value: values[0], color: colors[index % colors.length] }]
			: [];
	});
	const pieSupported =
		distributions.has(definition.id) && (!chart || (total !== null && shares.length === data.length));
	const ranked = [...shares].sort((left, right) => right.value - left.value);
	const leader =
		pieSupported && total > 0 && ranked.length > 1 && ranked[0].value > ranked[1].value ? ranked[0] : null;
	const insight = leader
		? leader.label + " accounts for " + number.format((100 * leader.value) / total) + "% of the current total."
		: null;
	return {
		types: pieSupported ? types : types.filter((type) => type !== "pie" && type !== "donut"),
		isDate,
		isHeatmap,
		entries,
		rows: data,
		shares,
		total,
		previousTotal,
		insight,
		hasData: data.some((row) => entries.some(({ key }) => Number.isFinite(row[key]))),
		partialData:
			failed.length > 0 || data.some((row) => Object.values(row.points).some((point) => point.value == null)),
	};
}
