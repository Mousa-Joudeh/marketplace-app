import { TZDate } from "react-day-picker";

export const ammanZone = "Asia/Amman";
const ammanFormat = new Intl.DateTimeFormat("en-CA", {
	timeZone: ammanZone,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});
export const weekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const ruleKinds = [
	["weekly_open", "Weekly working hours"],
	["extra_open", "Extra opening hours"],
	["blocked", "Blocked time"],
];
export const availabilityResources = ["spaces", "services", "packages"];

export function ammanInput(value) {
	if (!value) return "";
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "";
	const { year, month, day, hour, minute } = Object.fromEntries(
		ammanFormat.formatToParts(date).map(({ type, value }) => [type, value]),
	);
	return year + "-" + month + "-" + day + "T" + hour + ":" + minute;
}

export function parseAmmanInput(value) {
	const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
	if (!parts) throw new Error("Enter a valid date and time in Asia/Amman.");
	const [year, month, day, hour, minute] = parts.slice(1).map(Number);
	const date = new TZDate(year, month - 1, day, hour, minute, ammanZone);
	if (ammanInput(date) !== value) throw new Error("This date and time is unavailable in Asia/Amman.");
	return new Date(date.getTime()).toISOString().replace(".000Z", "+00:00");
}

export function availabilityScope(params) {
	const type = params.get("resource_type");
	const id = params.get("resource_id");
	return availabilityResources.includes(type) && /^\d+$/.test(id ?? "") && Number(id) > 0
		? { resource_type: type, resource_id: id }
		: {};
}

export function validRuleDateRange(from, until) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return false;
	const start = new Date(from + "T00:00:00Z");
	const end = new Date(until + "T00:00:00Z");
	if (!Number.isFinite(+start) || !Number.isFinite(+end)) return false;
	return (
		start.toISOString().slice(0, 10) === from &&
		end.toISOString().slice(0, 10) === until &&
		end >= start &&
		end - start <= 30 * 86400000
	);
}

export function ruleBody(values, scope, existing) {
	const { kind, reason } = values;
	const base = { ...(!existing ? scope : {}), kind, reason: reason.trim() || null };
	if (kind === "weekly_open") {
		const { start_time, end_time, effective_from, effective_until } = values;
		if (
			!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start_time) ||
			!/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(end_time) ||
			start_time >= end_time
		) {
			throw new Error("Working hours must end after they start on the same day. Use HH:mm or 24:00 for the end.");
		}
		if (effective_from && effective_until && effective_from > effective_until)
			throw new Error("The expiry date must follow the effective date.");
		return {
			...base,
			day_of_week: Number(values.day_of_week),
			start_time,
			end_time,
			effective_from: effective_from || null,
			effective_until: effective_until || null,
		};
	}
	const starts_at = parseAmmanInput(values.starts_at);
	const ends_at = parseAmmanInput(values.ends_at);
	if (ends_at <= starts_at || new Date(ends_at) - new Date(starts_at) > 31 * 86400000)
		throw new Error("Use a positive interval of up to 31 days.");
	return { ...base, starts_at, ends_at };
}

export function slotUnits(type, resource) {
	if (type === "spaces")
		return [
			["hourly", "Hourly"],
			["daily", "Daily"],
		].filter(([unit]) => Number(resource?.[unit + "_rate"]) > 0);
	if (type === "services" && resource && !resource.is_addon_only)
		return [[resource.pricing_unit, resource.pricing_unit === "fixed" ? "Fixed" : "Hourly"]];
	return type === "packages" && resource ? [["fixed", "Fixed"]] : [];
}
