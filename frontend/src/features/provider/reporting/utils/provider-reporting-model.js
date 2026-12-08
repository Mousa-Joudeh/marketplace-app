import { ammanDate, reportingPeriod, validateReportingPeriod } from "../../../dashboard/utils/reporting-period.js";
import { bookingDrillDown } from "../../bookings/utils/provider-booking-model.js";
import { providerPath } from "../../shared/provider-workspace.api.js";

export const reportingDays = 366;

export function reviewReplyEligible(response, id) {
	if (!Array.isArray(response?.data)) return false;
	const review = response.data.find((item) => item?.id === id);
	return review?.provider_reply === null && review.provider_replied_at === null;
}
export const reviewSorts = [
	["-created_at", "Newest"],
	["created_at", "Oldest"],
	["-rating", "Highest rating"],
	["rating", "Lowest rating"],
];

export function reportPeriod(params, optional = false, today = ammanDate()) {
	const from = params.get("from");
	const until = params.get("until");
	const period = { date_from: from, date_to: until };
	if (from && until && !validateReportingPeriod(period, today, reportingDays)) {
		const preset =
			["today", "last-7", "last-30"].find(
				(id) => period.date_to === today && period.date_from === reportingPeriod(id, today).date_from,
			) ?? "custom";
		return { period, preset, invalid: false };
	}
	return {
		period: optional ? null : reportingPeriod("last-30", today),
		preset: "last-30",
		invalid: params.has("from") || params.has("until"),
	};
}

export function periodFilters(period) {
	return period ? { from: period.date_from, until: period.date_to } : {};
}

export function reviewFilters(params, period) {
	const rating = params.get("rating");
	const sort = params.get("sort");
	const page = params.get("page");
	return {
		...periodFilters(period),
		rating: /^[1-5]$/.test(rating ?? "") ? rating : "",
		sort: reviewSorts.some(([key]) => key === sort) ? sort : "-created_at",
		page: /^[1-9]\d{0,4}$/.test(page ?? "") ? Math.min(Number(page), 10000) : 1,
	};
}

export function reportDrillDown(id, period, bucket) {
	if (period?.from && period.until) {
		const { from, until } = period;
		if (["booking_value", "qualifying_bookings", "booking_value_trend"].includes(id))
			return providerPath("/provider/finance", { from, until });
		if (["published_reviews", "average_rating", "rating_distribution"].includes(id)) {
			return providerPath("/provider/reviews", {
				from,
				until,
				rating: id === "rating_distribution" ? bucket : null,
			});
		}
	}
	return bookingDrillDown(id, period, bucket);
}
