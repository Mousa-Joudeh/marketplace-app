import { formatChartDate } from "../../../dashboard/utils/overview-chart-model.js";

const jod = new Intl.NumberFormat(undefined, { style: "currency", currency: "JOD", currencyDisplay: "code" });
const timeFormat = new Intl.DateTimeFormat(undefined, {
	timeZone: "Asia/Amman",
	dateStyle: "medium",
	timeStyle: "short",
});

const snapshots = new Set(["pending_bookings", "unread_threads", "upcoming_bookings"]);
const weeklyCharts = new Set(["bookings_created_trend", "booking_value_trend"]);
const trendIds = { bookings_created: "bookings_created_trend", booking_value: "booking_value_trend" };

export const queueTypes = {
	delivery_overdue: "Overdue delivery",
	delivery_due: "Delivery due within seven days",
	pending_booking: "Pending booking",
	unread_thread: "Unread customer conversation",
	unanswered_review: "Unanswered review",
};

export const activityTypes = {
	"provider.booking.accepted": "Booking accepted",
	"provider.booking.rejected": "Booking rejected",
	"provider.booking_delivery.created": "Delivery created",
	"provider.review.replied": "Review reply sent",
};

export function providerTimestamp(value) {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : timeFormat.format(date);
}

export const formatBookingValue = jod.format;

export function normalizeRegistry(data) {
	return {
		...data,
		kpis: Object.entries(data.kpis).map(([id, definition]) => ({ id, ...definition })),
		charts: Object.entries(data.charts).map(([id, definition]) => ({ id, ...definition })),
	};
}

function metricValue(value, unit) {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (unit === "JOD" && typeof value === "string" && /^\d+(\.\d{1,3})?$/.test(value)) {
		const amount = Number(value);
		return Number.isFinite(amount) ? amount : null;
	}
	return null;
}

export function kpiPresentation(definition, reading, chart) {
	const { id, unit, supports_comparison } = definition;
	const value = metricValue(reading?.value, unit);
	const comparison = reading?.comparison;
	const previous = metricValue(comparison?.previous_value, unit);
	const percent = metricValue(comparison?.percent_change);
	const trend =
		chart?.id === trendIds[id] && trendIds[id]
			? {
					label: "Weekly trend from " + chart.data.period.from + " to " + chart.data.period.until,
					points: chart.data.points.map((point) => ({
						key: point.from,
						value: metricValue(point.value, unit),
					})),
				}
			: null;
	return {
		definition: { ...definition, scope: snapshots.has(id) ? "snapshot" : "period", category: "bookings" },
		reading: {
			state: value === null ? "not_applicable" : "available",
			value,
			comparison:
				supports_comparison && value !== null && previous !== null && percent !== null
					? {
							state: "available",
							value: previous,
							absolute_change: value - previous,
							percent_change: percent,
						}
					: null,
		},
		trend,
	};
}

export function matchingReport(report, period, selection) {
	return (
		report?.timezone === "Asia/Amman" &&
		report.period?.from === period.date_from &&
		report.period?.until === period.date_to &&
		["kpis", "charts"].every((group) =>
			selection[group === "kpis" ? "kpi_ids" : "chart_ids"].every((id) =>
				report[group]?.some((item) => item.id === id),
			),
		)
	);
}

export function providerChart(definition, chart) {
	const weekly = weeklyCharts.has(definition.id);
	const rows = new Map();
	const sources = [["current", chart.data]];
	if (definition.supports_comparison && chart.comparison) sources.push(["previous", chart.comparison]);
	const entries = sources.map(([key, source]) => {
		source.points.forEach((point, index) => {
			const id = weekly ? index : (point.status ?? point.rating);
			const label = weekly
				? formatChartDate(point.from)
				: point.status
					? point.status[0].toUpperCase() + point.status.slice(1)
					: point.rating + (point.rating === 1 ? " star" : " stars");
			const row = rows.get(id) ?? { id, label, points: {}, date: point.from };
			const value = weekly ? metricValue(point.value, definition.unit) : metricValue(point.count);
			row[key] = value;
			row.points[key] = { key: point.from, value, range: weekly ? point.from + " – " + point.until : null };
			rows.set(id, row);
		});
		return {
			key,
			period: key,
			color: key === "current" ? "var(--primary)" : "var(--muted-foreground)",
			label: key === "current" ? "Current" : "Previous",
		};
	});
	return { type: weekly ? "area" : "horizontal_bar", model: { isDate: weekly, rows: [...rows.values()], entries } };
}
