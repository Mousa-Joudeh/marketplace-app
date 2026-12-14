import { listingPath, providerPath } from "../../../config/customer-catalog.js";
import { request } from "../../../services/api/client.js";
import { loadMixedCatalog } from "../catalog/catalog-api.js";

export const categories = ["all", "spaces", "services", "packages", "creatives", "companies"];
const listings = categories.slice(1, 4);
const providers = categories.slice(4);

export function searchTerm(value) {
	return Array.from(typeof value === "string" ? value.trim() : "")
		.slice(0, 100)
		.join("");
}

export function searchCategory(value) {
	return categories.includes(value) ? value : "all";
}

export function searchResultPath(type, slug) {
	return listingPath(type, slug) ?? (providers.includes(type) ? providerPath(slug) : null);
}

function items(response) {
	if (!Array.isArray(response?.data)) throw new Error("Unexpected marketplace result");
	return response.data.slice(0, 5);
}

export function marketplaceSearchParams(query, language, pageSize) {
	const params = new URLSearchParams({ per_page: String(pageSize), lang: language === "ar" ? "ar" : "en" });
	const term = searchTerm(query);
	if (term) params.set("search", term);
	return params;
}

export async function searchMarketplace(query, category, language, signal) {
	const params = marketplaceSearchParams(query, language, 5);
	const catalog = category === "all" ? listings : listings.filter((type) => type === category);
	const people = category === "all" ? providers : providers.filter((type) => type === category);
	const jobs = [];
	if (catalog.length)
		jobs.push({
			keys: catalog,
			run: async () => {
				const suffix = category === "all" ? "" : "/" + category;
				const response = suffix
					? await request("/api/marketplace/listings" + suffix + "?" + params, { signal })
					: await loadMixedCatalog(params, signal);
				return Object.fromEntries(
					catalog.map((type) => [
						type,
						items(suffix ? response : response[type]).map((row) => ({
							id: row.slug,
							title: row.title,
							subtitle: row.category?.name,
							image: /^\/api\/marketplace\/listings\//.test(row.images?.[0]?.url || "")
								? row.images[0].url
								: null,
						})),
					]),
				);
			},
		});
	for (const type of people)
		jobs.push({
			keys: [type],
			run: async () => {
				const filters = new URLSearchParams(params);
				filters.set("type", type === "creatives" ? "creative" : "company");
				const response = await request("/api/marketplace/providers?" + filters, { signal });
				return {
					[type]: items(response).map((row) => ({
						id: row.slug,
						title: row.display_name,
						subtitle: row.tagline || row.city,
					})),
				};
			},
		});
	const results = await Promise.allSettled(jobs.map((job) => job.run()));
	if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
	const groups = {};
	const failed = [];
	results.forEach((result, index) => {
		if (result.status === "fulfilled") Object.assign(groups, result.value);
		else failed.push(...jobs[index].keys);
	});
	return { groups, failed };
}
