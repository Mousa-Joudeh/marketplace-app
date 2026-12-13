import { request } from "../../../services/api/client.js";

const directory = "/api/marketplace/providers";
const limit = 12;

export async function loadCreatives(signal, day = Math.floor(Date.now() / 86400000)) {
	const page = (number) => request(directory + "?type=creative&per_page=" + limit + "&page=" + number, { signal });
	const first = await page(1);
	if (!Array.isArray(first?.data) || !Number.isSafeInteger(first?.last_page))
		throw new Error("Unexpected creative directory");
	const pageCount = Math.max(1, Math.min(1000, first.last_page));
	const start = (day % pageCount) + 1;
	const current = start === 1 ? first : await page(start);
	const candidates = start === 1 ? current.data : [...current.data, ...first.data];
	return [
		...new Map(
			candidates
				.filter((row) => row.type === "creative" && row.slug && row.display_name)
				.map((row) => [
					row.slug,
					{ slug: row.slug, name: row.display_name, city: row.city, tagline: row.tagline },
				]),
		).values(),
	].slice(0, limit);
}

export async function loadCreativeWork(slug, signal) {
	const portfolio = "/api/providers/" + encodeURIComponent(slug) + "/portfolio";
	const response = await request(portfolio + "?per_page=6", { signal });
	const prefix = portfolio + "/";
	const items = Array.isArray(response?.data) ? response.data : [];
	const featured = items.find(
		(item) =>
			item.media_type === "image" &&
			typeof item.media_url === "string" &&
			item.media_url.startsWith(prefix) &&
			/^\d+\/image$/.test(item.media_url.slice(prefix.length)),
	);
	return featured ? { url: featured.media_url } : null;
}
