import { request } from "../../../services/api/client.js";
import { catalogKinds, isCatalogSlug } from "../../../config/customer-catalog.js";
import { loadSpaceCustomer } from "../spaces/marketplace-spaces.js";

const root = "/api/marketplace";
const id = (value) => /^[1-9]\d*$/.test(String(value));

function listingPath(kind) {
	if (!catalogKinds.includes(kind)) throw new Error("Unknown catalog");
	return root + "/listings/" + kind;
}

export function catalogListing(kind, row) {
	if (!id(row?.id) || !isCatalogSlug(row.slug) || typeof row.title !== "string" || row.type !== kind) {
		throw new Error("Invalid catalog response");
	}
	const imagePath = listingPath(kind) + "/" + row.slug + "/images/";
	const encodedImagePath = listingPath(kind) + "/" + encodeURIComponent(row.slug) + "/images/";
	const images = (Array.isArray(row.images) ? row.images : [])
		.filter(
			(image) =>
				typeof image?.url === "string" &&
				[imagePath, encodedImagePath].some(
					(path) => image.url.startsWith(path) && id(image.url.slice(path.length)),
				),
		)
		.slice(0, 24);
	return { ...row, id: String(row.id), images };
}

export async function loadCatalog(kind, query, signal) {
	const response = await request(listingPath(kind) + "?" + query, { signal });
	return catalogPage(kind, response);
}

export function catalogPage(kind, response) {
	const meta = response?.meta;
	if (
		!Array.isArray(response?.data) ||
		![meta?.total, meta?.current_page, meta?.last_page].every(Number.isSafeInteger)
	) {
		throw new Error("Invalid catalog page");
	}
	return { listings: response.data.map((row) => catalogListing(kind, row)), meta };
}

export async function loadMixedCatalog(query, signal) {
	const response = await request(root + "/listings?" + query, { signal });
	return response?.data;
}

export async function loadCatalogDetail(kind, slug, language, signal) {
	if (!isCatalogSlug(slug)) throw new Error("Invalid listing");
	const response = await request(
		listingPath(kind) + "/" + encodeURIComponent(slug) + "?lang=" + (language === "ar" ? "ar" : "en"),
		{ signal },
	);
	return catalogListing(kind, response.data);
}

export async function loadCatalogOptions(field, search, language, signal) {
	const kind = { included_space: "spaces", included_service: "services" }[field];
	const url = kind ? listingPath(kind) : root + "/categories";
	const params = new URLSearchParams({ lang: language === "ar" ? "ar" : "en", per_page: kind ? "20" : "50" });
	if (search) params.set("search", search);
	const response = await request(url + "?" + params, { signal });
	if (!Array.isArray(response?.data)) throw new Error("Invalid catalog options");
	return response.data
		.map((row) => ({ value: row.slug, label: kind ? row.title : row.name }))
		.filter(({ value, label }) => isCatalogSlug(value) && typeof label === "string" && label.trim());
}

export async function loadCatalogCustomer(signal) {
	try {
		return (await loadSpaceCustomer(signal)) ?? "denied";
	} catch (error) {
		if (error.status === 401) return "guest";
		throw error;
	}
}

export async function loadCatalogFavorites(kind, customer, signal) {
	if (!catalogKinds.includes(kind)) throw new Error("Invalid favorite type");
	const ids = new Set();
	for (let page = 1; page <= 1000; page++) {
		const result = await request(
			"/api/customer/favorites?" + new URLSearchParams({ type: kind, per_page: "50", page: String(page) }),
			{ signal },
		);
		if (!Array.isArray(result?.data)) throw new Error("Invalid favorites response");
		for (const entry of result.data) {
			if (entry.type === kind && id(entry.listing_id)) ids.add(String(entry.listing_id));
		}
		if (!result.next_page_url) {
			await verifyCatalogCustomer(customer, signal);
			return ids;
		}
	}
	throw new Error("Favorite status could not be verified");
}

export async function verifyCatalogCustomer(customer, signal) {
	if ((await loadCatalogCustomer(signal)) !== customer) {
		const error = new Error("Customer session changed");
		error.name = "FavoriteSessionChanged";
		throw error;
	}
}

export async function changeCatalogFavorite(kind, listing, saved, customer, notes) {
	if (!catalogKinds.includes(kind) || !id(listing)) throw new Error("Invalid favorite");
	await request("/sanctum/csrf-cookie");
	await verifyCatalogCustomer(customer);
	const options = { method: saved ? "DELETE" : "PUT" };
	if (notes !== undefined) {
		if (saved || (notes !== null && (typeof notes !== "string" || Array.from(notes).length > 1000))) {
			throw new Error("Invalid favorite notes");
		}
		options.body = { notes };
	}
	return request("/api/customer/favorites/" + kind + "/" + listing, options);
}
