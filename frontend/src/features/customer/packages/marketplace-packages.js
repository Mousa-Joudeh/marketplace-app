import { request } from "../../../services/api/client.js";

const endpoint = "/api/marketplace/listings/packages";
const limit = 12;
const languageParam = (language) => (language === "ar" ? "ar" : "en");

export function publicPackage(row) {
	const pricing = row.pricing ?? {};
	const details = row.details ?? {};
	const amount = pricing.price;
	const numeric = typeof amount === "number" || (typeof amount === "string" && amount.trim()) ? Number(amount) : NaN;
	return {
		id: String(row.id),
		slug: row.slug,
		title: row.title,
		category: row.category?.name,
		provider: row.provider?.display_name,
		description: row.description,
		price:
			pricing.currency === "JOD" && pricing.unit === "fixed" && Number.isFinite(numeric) && numeric >= 0
				? numeric
				: null,
		duration: details.session_duration_minutes,
		participants: details.max_participants,
		deliverables: details.deliverables,
		scopeLimits: details.scope_limits,
		requirements: details.client_requirements,
		image: row.images?.find(({ url }) =>
			/^\/api\/marketplace\/listings\/packages\/[^/?#]+\/images\/\d+$/.test(url),
		),
	};
}

export async function loadPackages(language, signal) {
	const response = await request(endpoint + "?per_page=" + limit + "&lang=" + languageParam(language), { signal });
	if (!Array.isArray(response?.data) || !Number.isSafeInteger(response?.meta?.total))
		throw new Error("Unexpected Packages response");
	return { items: response.data.slice(0, limit).map(publicPackage), total: response.meta.total };
}

export async function loadPackage(slug, language, signal) {
	const response = await request(endpoint + "/" + encodeURIComponent(slug) + "?lang=" + languageParam(language), {
		signal,
	});
	if (!response?.data?.slug) throw new Error("Unexpected Package response");
	return publicPackage(response.data);
}
