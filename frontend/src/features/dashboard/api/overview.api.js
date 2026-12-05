import { request } from "@/services/api/client";
import { overviewChartIds } from "../utils/overview-chart-model";

const preferencesPath = "/api/admin/dashboard/preferences";

export const readOverviewRegistry = (signal) => request("/api/admin/dashboard/registry", { signal });
export const readOverviewPreferences = (signal) => request(preferencesPath, { signal });

export async function writeOverviewPreferences(body) {
	try {
		return await request(preferencesPath, { method: "PUT", body });
	} catch (error) {
		if (error.status !== 419) throw error;
		await request("/sanctum/csrf-cookie");
		return request(preferencesPath, { method: "PUT", body });
	}
}

export function overviewSelection(preferences, definitions) {
	const featured = preferences.featured_kpi_id;
	const eligible = definitions.some(({ id, featured_eligible }) => id === featured && featured_eligible);
	if (!eligible || !preferences.kpi_ids.includes(featured)) {
		return { ...preferences, featured_kpi_id: null };
	}

	const visible = new Set([featured, ...preferences.kpi_ids.filter((id) => id !== featured).slice(0, 6)]);
	return { ...preferences, kpi_ids: preferences.kpi_ids.filter((id) => visible.has(id)) };
}

export function readOverviewReport(period, preferences, signal, explorer) {
	const query = new URLSearchParams({ ...period, include_kpi_trends: "1" });
	for (const id of preferences.kpi_ids) query.append("kpi_ids[]", id);
	for (const id of preferences.chart_widget_ids) query.append("chart_ids[]", id);
	if (explorer) query.set("explorer_chart_id", explorer);
	return request("/api/admin/analytics/batch?" + query, { signal });
}

export function getKpiTrend(report, definition) {
	const id = definition?.trend_chart_id;
	if (!id) return null;
	const chart = report?.charts?.[id] ?? report?.kpi_trends?.[id];
	return chart?.series?.find((series) => series.metric_id === definition.id && series.state === "available") ?? null;
}

export function overviewDestination(destination, resolveDestination) {
	const resolved = destination && resolveDestination(destination.path);
	if (!resolved) return null;
	const url = new URL(resolved, "https://marketplace.invalid");
	for (const [key, value] of Object.entries(destination.filters ?? {})) {
		if (["string", "number", "boolean"].includes(typeof value)) url.searchParams.set(key, value);
	}
	return { pathname: url.pathname, search: url.search, hash: url.hash };
}

export function reportMatchesSelection(report, period, preferences, explorer) {
	if (
		!report?.as_of ||
		report.period?.timezone !== "Asia/Amman" ||
		(report.explorer_chart_id ?? null) !== (explorer ?? null)
	)
		return false;
	const chartIds = overviewChartIds(preferences, explorer);
	return (
		report.period.date_from === period.date_from &&
		report.period.date_to === period.date_to &&
		Object.keys(report.kpis ?? {}).length === preferences.kpi_ids.length &&
		Object.keys(report.charts ?? {}).length === chartIds.length &&
		preferences.kpi_ids.every((id) => Object.hasOwn(report.kpis, id)) &&
		chartIds.every((id) => Object.hasOwn(report.charts, id))
	);
}
