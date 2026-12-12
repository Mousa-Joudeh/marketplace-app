import { request } from "../../../services/api/client.js";

export const discoveryLimit = 12;
const listingsPath = "/api/marketplace/listings/spaces";

function decimal(value) {
	if ((typeof value !== "string" && typeof value !== "number") || String(value).trim() === "") return null;
	const number = Number(value);
	return Number.isFinite(number) && number >= 0 ? number : null;
}

export function publicSpace(row) {
	const details = row.details || {};
	return {
		id: String(row.id),
		slug: row.slug,
		title: row.title,
		description: row.description,
		category: row.category?.name,
		provider: row.provider?.display_name,
		hourly: decimal(row.pricing?.hourly_rate),
		daily: decimal(row.pricing?.daily_rate),
		location: [...new Set([details.city, details.district].filter(Boolean))].join(" · "),
		capacity: decimal(details.capacity),
		amenities: Array.isArray(details.amenities)
			? details.amenities.filter((item) => typeof item === "string" && item.trim()).slice(0, 12)
			: [],
		image: row.images?.find(
			({ url }) =>
				typeof url === "string" && /^\/api\/marketplace\/listings\/spaces\/[^/]+\/images\/\d+$/.test(url),
		),
	};
}

function languageParam(language) {
	return language === "ar" ? "ar" : "en";
}

export async function loadSpaces(language, signal) {
	const response = await request(listingsPath + "?per_page=" + discoveryLimit + "&lang=" + languageParam(language), {
		signal,
	});
	if (!Array.isArray(response?.data) || !Number.isSafeInteger(response?.meta?.total))
		throw new Error("Unexpected Spaces response");
	return { spaces: response.data.slice(0, discoveryLimit).map(publicSpace), total: response.meta.total };
}

export async function loadSpace(slug, language, signal) {
	const response = await request(listingsPath + "/" + encodeURIComponent(slug) + "?lang=" + languageParam(language), {
		signal,
	});
	if (!response?.data?.slug) throw new Error("Unexpected Space response");
	return publicSpace(response.data);
}

export async function loadSpaceCustomer(signal) {
	const identity = await request("/api/user", { signal });
	return identity?.role === "customer" && identity.status === "active" && Number.isSafeInteger(identity.id)
		? identity.id
		: null;
}

export async function loadSpaceFavorites(signal) {
	const ids = new Set();
	for (let page = 1; page <= 3; page++) {
		const data = await request("/api/customer/favorites?type=spaces&per_page=50&page=" + page, { signal });
		for (const item of data?.data || []) ids.add(String(item.listing_id));
		if (!data?.next_page_url) return ids;
	}
	return null;
}

export async function changeSpaceFavorite(id, saved, customer, signal) {
	if (!/^[1-9]\d*$/.test(id)) throw new Error("Invalid listing");
	await request("/sanctum/csrf-cookie", { signal });
	if ((await loadSpaceCustomer(signal)) !== customer) throw new Error("Customer session changed");
	await request("/api/customer/favorites/spaces/" + id, { method: saved ? "DELETE" : "PUT", signal });
}
