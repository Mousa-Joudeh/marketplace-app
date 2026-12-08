export const bookingStatuses = ["pending", "confirmed", "completed", "cancelled", "rejected"];
export const bookingSorts = [
	["-created_at", "Newest created"],
	["created_at", "Oldest created"],
	["starts_at", "Earliest start"],
	["-starts_at", "Latest start"],
];
export const bookingFileTypes = ["application/pdf", "image/jpeg", "image/png"];

export function validBookingId(id) {
	return /^[1-9]\d*$/.test(String(id ?? ""));
}
export function bookingRoute(id, tab = "") {
	return validBookingId(id) ? "/provider/bookings/" + id + (tab ? "/" + tab : "") : null;
}
function days(value) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return NaN;
	const day = new Date(value + "T00:00:00Z");
	return Number.isFinite(+day) && day.toISOString().slice(0, 10) === value ? +day : NaN;
}
export function validBookingRange(from, until) {
	const start = days(from),
		end = days(until);
	return end >= start && end - start <= 365 * 86400000;
}
export function bookingFilters(params) {
	const status = params.get("status");
	const sort = params.get("sort");
	const from = params.get("from"),
		until = params.get("until");
	const page = Number(params.get("page")),
		size = Number(params.get("per_page"));
	return {
		search: (params.get("search") ?? "").trim().slice(0, 32),
		status: bookingStatuses.includes(status) ? status : "",
		sort: bookingSorts.some(([key]) => key === sort) ? sort : "-created_at",
		...(validBookingRange(from, until) ? { from, until } : {}),
		page: Number.isInteger(page) && page > 0 ? Math.min(page, 10000) : 1,
		per_page: [10, 15, 25, 50].includes(size) ? size : 25,
	};
}
export function bookingDrillDown(id, period, status) {
	if (id === "pending_bookings") return "/provider/bookings?status=pending";
	if (!["bookings_created", "bookings_created_trend", "booking_status"].includes(id)) return null;
	const from = period?.from ?? period?.date_from,
		until = period?.until ?? period?.date_to;
	if (
		!validBookingRange(from, until) ||
		(id === "booking_status" && status != null && !bookingStatuses.includes(status))
	)
		return null;
	return "/provider/bookings?" + new URLSearchParams({ from, until, ...(status ? { status } : {}) });
}
export function queueBookingRoute(type, id) {
	if (type === "pending_booking") return bookingRoute(id);
	if (type === "unread_thread") return bookingRoute(id, "messages");
	if (type === "delivery_due" || type === "delivery_overdue") return bookingRoute(id, "deliveries");
	return null;
}
export function bookingFileError(file) {
	if (!file || !bookingFileTypes.includes(file.type)) return "Choose a PDF, JPEG or PNG file.";
	return file.size > 10 * 1024 * 1024 || !file.size ? "Choose a nonempty file up to 10 MiB." : "";
}
export function safeDeliveryUrl(value) {
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
	} catch {
		return null;
	}
}
export function mergeMessages(pages) {
	return [
		...new Map(pages.flatMap((page) => page.data).map((message) => [String(message.id), message])).values(),
	].sort(
		(a, b) =>
			a.created_at.localeCompare(b.created_at) ||
			String(a.id).localeCompare(String(b.id), "en", { numeric: true }),
	);
}
export function bookingMoney(value, currency) {
	if (value == null || !/^[A-Z]{3}$/.test(currency ?? "")) return "—";
	return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 3 }).format(value);
}
