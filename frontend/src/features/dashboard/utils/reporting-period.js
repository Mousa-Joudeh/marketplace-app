const DAY_MS = 86_400_000;
const dateFormat = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Asia/Amman",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

export const REPORTING_PRESETS = [
	["today", "Today"],
	["last-7", "Last 7 days"],
	["last-30", "Last 30 days"],
	["custom", "Custom range"],
];

export function ammanDate(now = new Date()) {
	const parts = Object.fromEntries(dateFormat.formatToParts(now).map(({ type, value }) => [type, value]));
	return [parts.year, parts.month, parts.day].join("-");
}

function dayNumber(value) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
	const day = Date.parse(value + "T00:00:00Z");
	return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value ? day : NaN;
}

export function reportingPeriod(preset, today, custom) {
	if (preset === "custom" && custom) return custom;
	const days = preset === "today" ? 1 : preset === "last-7" ? 7 : 30;
	return {
		date_from: new Date(dayNumber(today) - (days - 1) * DAY_MS).toISOString().slice(0, 10),
		date_to: today,
	};
}

export function validateReportingPeriod(period, today, maxDays = 90) {
	const start = dayNumber(period.date_from);
	const end = dayNumber(period.date_to);
	if (!Number.isFinite(start) || !Number.isFinite(end)) return "Enter a valid start and end date.";
	if (start > end) return "The end date must be on or after the start date.";
	if (end > dayNumber(today)) return "The end date cannot be in the future.";
	if (end - start > (maxDays - 1) * DAY_MS) return `Choose a range of no more than ${maxDays} days.`;
	return "";
}
