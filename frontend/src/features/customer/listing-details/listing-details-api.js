import { request, postWithCsrf } from "../../../services/api/client.js";
import { listingPath } from "../../../config/customer-catalog.js";

function resource(item) {
	const path = listingPath(item.type, item.slug);
	if (!path) throw new Error("Invalid listing");
	return path;
}

export async function getReviews(item, rating, page, signal) {
	const query = new URLSearchParams({ page, per_page: 5 });
	if (rating) query.set("rating", rating);
	const result = await request("/api/marketplace/listings" + resource(item) + "/reviews?" + query, { signal });
	if (!Array.isArray(result?.data) || !Array.isArray(result.summary?.distribution))
		throw new Error("Invalid reviews");
	return result;
}

function selection({ unit, participants, extras }) {
	return {
		unit,
		participant_count: Number(participants),
		add_ons: Object.entries(extras).map(([id, quantity]) => ({ id, quantity: Number(quantity) })),
	};
}

export async function getAvailability(item, form, signal) {
	const { add_ons, ...fields } = selection(form);
	const query = new URLSearchParams({ ...fields, from: form.date, until: form.date });
	if (form.unit === "hourly") query.set("duration_minutes", form.duration);
	add_ons.forEach(({ id, quantity }, index) => {
		query.set("add_ons[" + index + "][id]", id);
		query.set("add_ons[" + index + "][quantity]", quantity);
	});
	const result = await request("/api/marketplace/listings" + resource(item) + "/availability?" + query, { signal });
	if (!Array.isArray(result?.data?.slots)) throw new Error("Invalid availability");
	return result.data;
}

export async function getQuote(item, form, { starts_at, ends_at }) {
	const result = await postWithCsrf(
		"/api/customer/quotes" + resource(item),
		{ ...selection(form), starts_at, ends_at },
		true,
	);
	if (result?.data?.pricing?.total == null) throw new Error("Invalid quote");
	return result.data.pricing;
}
export async function createBooking(item, form, { starts_at, ends_at }, client_request_id) {
	const result = await postWithCsrf(
		"/api/customer/bookings" + resource(item),
		{ ...selection(form), starts_at, ends_at, client_request_id },
		true,
	);
	if (!/^[1-9]\d*$/.test(result?.data?.id)) throw new Error("Invalid booking");
	return result.data.id;
}
