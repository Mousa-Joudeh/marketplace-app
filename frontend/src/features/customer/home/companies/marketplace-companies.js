import { request } from "../../../../services/api/client.js";

const directory = "/api/marketplace/providers?type=company&per_page=8";
const priorities = ["services", "packages", "spaces"];

function ownedListingImages(group, slug, kind) {
	return (group?.data ?? []).flatMap((listing) => {
		if (listing.provider?.slug !== slug || !listing.slug) return [];
		const prefix = "/api/marketplace/listings/" + kind + "/" + encodeURIComponent(listing.slug) + "/images/";
		return (listing.images ?? [])
			.map(({ url }) => url)
			.filter(
				(url) => typeof url === "string" && url.startsWith(prefix) && /^\d+$/.test(url.slice(prefix.length)),
			);
	});
}

async function hydrate(company, signal) {
	const profile = "/api/providers/" + encodeURIComponent(company.slug);
	const portfolio = profile + "/portfolio";
	const [identity, work] = await Promise.allSettled([
		request(profile, { signal }),
		request(portfolio + "?per_page=4", { signal }),
	]);
	signal?.throwIfAborted();
	const detail =
		identity.status === "fulfilled" && identity.value?.data?.slug === company.slug ? identity.value.data : null;
	const entries = work.status === "fulfilled" ? work.value?.data : null;
	const backgrounds = new Set(
		(Array.isArray(entries) ? entries : [])
			.filter(
				(item) =>
					item.media_type === "image" &&
					typeof item.media_url === "string" &&
					item.media_url.startsWith(portfolio + "/") &&
					/^\d+\/image$/.test(item.media_url.slice(portfolio.length + 1)),
			)
			.map((item) => item.media_url),
	);
	if (backgrounds.size < 4) {
		try {
			const { data } = await request(
				"/api/marketplace/listings?per_page=4&provider=" + encodeURIComponent(company.slug),
				{ signal },
			);
			for (const kind of priorities) {
				for (const url of ownedListingImages(data?.[kind], company.slug, kind)) backgrounds.add(url);
				if (backgrounds.size >= 4) break;
			}
		} catch {
			signal?.throwIfAborted();
		}
	}
	return {
		...company,
		tagline: company.tagline || detail?.tagline || detail?.bio || "",
		categories: (detail?.categories ?? [])
			.map(({ name }) => name)
			.filter(Boolean)
			.slice(0, 3),
		backgrounds: [...backgrounds].slice(0, 4),
	};
}

export async function loadCompanies(signal) {
	const response = await request(directory, { signal });
	if (!Array.isArray(response?.data)) throw new Error("Unexpected company directory");
	const selected = new Map();
	for (const row of response.data) {
		if (
			row.type !== "company" ||
			typeof row.slug !== "string" ||
			!row.slug ||
			!row.display_name ||
			selected.has(row.slug)
		)
			continue;
		selected.set(row.slug, { slug: row.slug, name: row.display_name, city: row.city, tagline: row.tagline });
		if (selected.size === 8) break;
	}
	const results = [];
	const companies = [...selected.values()];
	for (let index = 0; index < companies.length; index += 3) {
		signal?.throwIfAborted();
		results.push(
			...(await Promise.all(companies.slice(index, index + 3).map((company) => hydrate(company, signal)))),
		);
	}
	return results;
}
