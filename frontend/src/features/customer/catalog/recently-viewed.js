import { catalogKinds, isCatalogSlug } from "../../../config/customer-catalog.js";

const key = "capture.catalog.recent.v1";
const keep = 6;
const lifetime = 7 * 24 * 60 * 60 * 1000;

function read(storage) {
	try {
		const records = JSON.parse(storage?.getItem(key) ?? "[]");
		if (!Array.isArray(records)) return [];
		return records
			.filter(
				(record) =>
					catalogKinds.includes(record?.kind) &&
					isCatalogSlug(record.slug) &&
					Number.isFinite(record.at) &&
					record.at <= Date.now() &&
					Date.now() - record.at <= lifetime,
			)
			.slice(0, keep);
	} catch {
		return [];
	}
}

function browserStorage() {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
}

export function recentlyViewed(kind, storage = browserStorage()) {
	return read(storage)
		.filter((record) => record.kind === kind)
		.map((record) => record.slug);
}

export function recordViewed(kind, slug, storage = browserStorage()) {
	if (!catalogKinds.includes(kind) || !isCatalogSlug(slug)) return;
	const records = read(storage).filter((record) => record.kind !== kind || record.slug !== slug);
	try {
		storage?.setItem(key, JSON.stringify([{ kind, slug, at: Date.now() }, ...records].slice(0, keep)));
	} catch {
		// Browsing remains available when local storage is blocked.
	}
}
