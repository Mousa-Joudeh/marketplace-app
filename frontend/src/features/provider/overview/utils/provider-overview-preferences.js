import { REPORTING_PRESETS, validateReportingPeriod } from "../../../dashboard/utils/reporting-period.js";

export const providerMaxReportingDays = 366;
const defaultPeriod = { preset: "last-30", custom: null };

export function dashboardStorageKey(accountId) {
	return "capture:provider:" + accountId + ":overview:v1";
}

function selection(value, fallback, options, max) {
	const ids = new Set(options.map(({ id }) => id));
	const selected = Array.isArray(value) ? value : fallback;
	return [...new Set(selected)].filter((id) => ids.has(id)).slice(0, max);
}

export function overviewPreferences(saved, registry, today) {
	const preset = REPORTING_PRESETS.some(([id]) => id === saved?.preset) ? saved.preset : defaultPeriod.preset;
	const custom = saved?.custom;
	const validCustom = custom && !validateReportingPeriod(custom, today, providerMaxReportingDays);
	const period =
		preset === "custom" && !validCustom
			? defaultPeriod
			: { preset, custom: validCustom ? { date_from: custom.date_from, date_to: custom.date_to } : null };
	return {
		...period,
		kpi_ids: selection(saved?.kpi_ids, registry.defaults.kpi_ids, registry.kpis, registry.limits.kpis),
		chart_ids: selection(saved?.chart_ids, registry.defaults.chart_ids, registry.charts, registry.limits.charts),
	};
}

export function readOverviewPreferences(accountId) {
	try {
		return JSON.parse(localStorage.getItem(dashboardStorageKey(accountId)));
	} catch {
		return null;
	}
}

export function writeOverviewPreferences(accountId, preferences) {
	try {
		localStorage.setItem(dashboardStorageKey(accountId), JSON.stringify(preferences));
		return true;
	} catch {
		return false;
	}
}
