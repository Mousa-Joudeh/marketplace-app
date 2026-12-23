import { catalogKinds } from "../../../config/customer-catalog.js";
import { request } from "../../../services/api/client.js";
import { catalogListing, verifyCatalogCustomer } from "../catalog/catalog-api.js";

export const favoriteTypes = ["all", ...catalogKinds];
export const favoriteSorts = ["newest", "oldest", "title", "-title"];
export const favoritePageSize = 15;

export function favoriteSearch(value) {
	return Array.from(typeof value === "string" ? value.trim() : "")
		.slice(0, 120)
		.join("");
}

export function readFavoriteFilters(params) {
	const type = params.get("type");
	const sort = params.get("sort");
	return {
		type: favoriteTypes.includes(type) ? type : "all",
		sort: favoriteSorts.includes(sort) ? sort : "newest",
		query: favoriteSearch(params.get("q")),
	};
}

export function favoriteParams({ type, sort, query }) {
	const params = new URLSearchParams();
	if (type !== "all" && favoriteTypes.includes(type)) params.set("type", type);
	if (favoriteSorts.includes(sort) && sort !== "newest") params.set("sort", sort);
	const term = favoriteSearch(query);
	if (term) params.set("q", term);
	return params;
}

function favoriteItem(row) {
	if (
		!catalogKinds.includes(row?.type) ||
		!/^[1-9]\d*$/.test(String(row.listing_id)) ||
		typeof row.available !== "boolean"
	)
		throw new Error("Invalid saved listing");
	const listingId = String(row.listing_id);
	const listing = row.available ? catalogListing(row.type, row.listing) : null;
	if (listing && listing.id !== listingId) throw new Error("Invalid saved listing");
	return {
		type: row.type,
		listingId,
		listing,
		notes: listing && typeof row.notes === "string" ? row.notes : null,
	};
}

export async function loadFavoritePage(customer, filters, page, signal) {
	const params = new URLSearchParams({ sort: filters.sort, page: String(page), per_page: String(favoritePageSize) });
	if (filters.type !== "all") params.set("type", filters.type);
	if (filters.query) params.set("search", filters.query);
	const response = await request("/api/customer/favorites?" + params, { signal });
	await verifyCatalogCustomer(customer, signal);
	if (
		!Array.isArray(response?.data) ||
		response.current_page !== page ||
		!Number.isSafeInteger(response.total) ||
		response.total < 0 ||
		!Number.isSafeInteger(response.last_page) ||
		response.last_page < 1
	) {
		throw new Error("Invalid favorites page");
	}
	const items = response.data.map(favoriteItem);
	if (filters.type !== "all" && items.some((item) => item.type !== filters.type)) {
		throw new Error("Unexpected favorites type");
	}
	return { items, total: response.total, nextPage: page < Math.min(response.last_page, 1000) ? page + 1 : undefined };
}
