import { request } from "../../../../services/api/client.js";

const limit = 36;

export function reviewVariant(review) {
	return review.media?.some((item) => item.type === "video") ? "video" : review.media?.length ? "photo" : "text";
}

export async function loadReviews(signal) {
	const selected = new Map();
	let succeeded = false;
	const seenProviders = new Set();
	for (let page = 1; page <= 2 && selected.size < limit; page++) {
		const directory = await request("/api/marketplace/providers?per_page=12&page=" + page, { signal });
		if (!Array.isArray(directory?.data)) throw new Error("Unexpected public provider directory");
		const providers = directory.data
			.filter((row) => {
				if (typeof row.slug !== "string" || !row.slug || seenProviders.has(row.slug)) return false;
				seenProviders.add(row.slug);
				return true;
			})
			.slice(0, 12);
		for (let start = 0; start < providers.length && selected.size < limit; start += 4) {
			const groups = await Promise.allSettled(
				providers.slice(start, start + 4).map(async (provider) => {
					const path =
						"/api/marketplace/providers/" + encodeURIComponent(provider.slug) + "/reviews?per_page=6";
					const response = await request(path, { signal });
					if (!Array.isArray(response?.data)) throw new Error("Unexpected public reviews");
					return response.data.slice(0, 6).map((row) => ({ row, provider }));
				}),
			);
			signal?.throwIfAborted();
			for (let offset = 0; offset < 6 && selected.size < limit; offset++) {
				for (const group of groups) {
					if (group.status !== "fulfilled") continue;
					succeeded = true;
					const item = group.value[offset];
					if (!item) continue;
					const { row, provider } = item;
					if (
						typeof row.id !== "string" ||
						!row.id ||
						selected.has(row.id) ||
						typeof row.comment !== "string" ||
						!row.comment.trim() ||
						!Number.isInteger(row.rating) ||
						row.rating < 1 ||
						row.rating > 5
					)
						continue;
					selected.set(row.id, {
						id: row.id,
						comment: row.comment,
						rating: row.rating,
						date: row.reviewed_at,
						provider: provider.display_name,
						anonymous: row.is_anonymous === true,
						media: [],
					});
					if (selected.size === limit) break;
				}
			}
		}
		if (!providers.length || page >= directory.last_page) break;
	}
	if (!succeeded && seenProviders.size) throw new Error("Public reviews unavailable");
	return [...selected.values()];
}
