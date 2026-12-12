import { request } from "../../../services/api/client.js";

const endpoint = "/api/marketplace/listings/services";
const limit = 12;

export function publicService(row) {
	const pricing = row.pricing ?? {};
	const details = row.details ?? {};
	const hasPrice =
		typeof pricing.price === "number" || (typeof pricing.price === "string" && pricing.price.trim() !== "");
	const price = hasPrice ? Number(pricing.price) : NaN;
	return {
		id: String(row.id),
		slug: row.slug,
		title: row.title,
		description: row.description,
		category: row.category?.name,
		provider: row.provider?.display_name,
		price: Number.isFinite(price) && price >= 0 ? price : null,
		currency: pricing.currency,
		unit: pricing.unit,
		addOnOnly: pricing.add_on_only === true,
		duration: details.estimated_duration_minutes,
		locationMode: details.location_mode,
		deliverables: details.deliverables,
		scopeLimits: details.scope_limits,
		requirements: details.client_requirements,
		image: row.images?.find((image) =>
			/^\/api\/marketplace\/listings\/services\/[^/?#]+\/images\/\d+$/.test(image?.url),
		),
	};
}

export async function loadServices(language, signal) {
	const response = await request(endpoint + "?per_page=" + limit + "&lang=" + (language === "ar" ? "ar" : "en"), {
		signal,
	});
	if (!Array.isArray(response?.data) || !Number.isSafeInteger(response?.meta?.total))
		throw new Error("Unexpected Services response");
	return { items: response.data.slice(0, limit).map(publicService), total: response.meta.total };
}

export async function loadService(slug, language, signal) {
	const response = await request(
		endpoint + "/" + encodeURIComponent(slug) + "?lang=" + (language === "ar" ? "ar" : "en"),
		{ signal },
	);
	if (!response?.data?.slug) throw new Error("Unexpected Service response");
	return publicService(response.data);
}
