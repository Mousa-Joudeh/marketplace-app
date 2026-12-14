import { catalogKinds, isCatalogSlug } from "../../../config/customer-catalog.js";
import { request } from "../../../services/api/client.js";

export const directoryPageSize = 15;
export const providerSorts = ["name", "-name", "-rating", "rating", "-review_count", "review_count"];

export function directoryFilters(input) {
	const params = new URLSearchParams();
	for (const field of ["search", "city", "category"]) {
		const value = input.get(field)?.trim();
		if (value)
			params.set(
				field,
				Array.from(value)
					.slice(0, field === "category" ? 255 : 100)
					.join(""),
			);
	}
	const minimum = input.get("min_rating");
	if (/^[1-5](?:\.\d{1,2})?$/.test(minimum ?? "") && Number(minimum) <= 5) params.set("min_rating", minimum);
	const listingType = input.get("listing_type");
	if (catalogKinds.includes(listingType)) params.set("listing_type", listingType);
	const sort = input.get("sort");
	if (sort !== "name" && providerSorts.includes(sort)) params.set("sort", sort);
	return params;
}

export async function loadProviderDirectory(type, filters, language, page, signal, pageSize = directoryPageSize) {
	const params = directoryFilters(new URLSearchParams(filters));
	params.set("type", type);
	params.set("lang", language === "ar" ? "ar" : "en");
	params.set("per_page", String(pageSize));
	params.set("page", String(page));
	const result = await request("/api/marketplace/providers?" + params, { signal });
	if (
		!Array.isArray(result?.data) ||
		result.current_page !== page ||
		![result.last_page, result.total].every(Number.isSafeInteger) ||
		result.last_page < 1 ||
		result.total < 0
	)
		throw new Error("Invalid provider directory page");
	return {
		providers: result.data.filter((row) => row?.type === type && isCatalogSlug(row.slug)),
		total: result.total,
		nextPage: page < Math.min(1000, result.last_page) ? page + 1 : undefined,
	};
}

export function portfolioImages(provider) {
	const prefix = `/api/providers/${encodeURIComponent(provider.slug)}/portfolio/`;
	const items = Array.isArray(provider.portfolio_preview) ? provider.portfolio_preview : [];
	const images = items.filter(
		(item) =>
			item?.media_type === "image" &&
			typeof item.media_url === "string" &&
			item.media_url.startsWith(prefix) &&
			/^[1-9]\d*\/image$/.test(item.media_url.slice(prefix.length)),
	);
	images.sort((first, second) => Number(second.is_featured === true) - Number(first.is_featured === true));
	return [...new Set(images.map((image) => image.media_url))].slice(0, 3);
}
