import { request } from "../../../services/api/client.js";
import { providerPath, listingPath } from "../../../config/customer-catalog.js";

function endpoint(slug) {
	const path = providerPath(slug);
	if (!path) throw new Error("Invalid provider");
	return "/api" + path;
}
export async function loadProfile(slug, signal) {
	const { data } = await request(endpoint(slug), { signal });
	if (data?.slug !== slug || !data.listing_counts || !data.rating)
		throw Object.assign(new Error("Unavailable profile"), { status: 404 });
	return data;
}
export function publicWork(slug, item) {
	const { media_type: type, media_url: url } = item;
	const image =
		type === "image" && /^[1-9]\d*$/.test(item.id) && url === endpoint(slug) + "/portfolio/" + item.id + "/image";
	const video =
		type === "video" && /^https:\/\/(?:www\.youtube\.com\/watch\?v=[\w-]{11}|vimeo\.com\/[1-9]\d{0,11})$/.test(url);
	const links = (item.listing_links ?? [])
		.map(({ type, slug }) => ({ type, path: listingPath(type, slug) }))
		.filter((link) => link.path);
	return { ...item, media_url: image || video ? url : null, links };
}
export async function loadWork(slug, type, page, signal) {
	const params = new URLSearchParams({ page, per_page: 12 });
	if (type) params.set("media_type", type);
	const { data, meta } = await request(endpoint(slug) + "/portfolio?" + params, { signal });
	if (!Array.isArray(data) || meta?.page !== page || !Number.isInteger(meta.last_page))
		throw new Error("Invalid portfolio");
	return {
		items: data.map((item) => publicWork(slug, item)),
		next: page < Math.min(meta.last_page, 1000) ? page + 1 : undefined,
	};
}
export async function loadReviews(slug, rating, page, signal) {
	const params = new URLSearchParams({ page, per_page: 5 });
	if (rating) params.set("rating", rating);
	const result = await request("/api/marketplace" + providerPath(slug) + "/reviews?" + params, { signal });
	if (!Array.isArray(result?.data) || result.summary?.distribution?.length !== 5) throw new Error("Invalid reviews");
	return result;
}
