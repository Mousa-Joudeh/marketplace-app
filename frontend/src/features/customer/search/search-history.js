import { searchCategory, searchTerm } from "./marketplace-search.js";

const limit = 8;

export async function historyKey(identity) {
	if (!identity) return "capture.search.v1.guest";
	if (!Number.isSafeInteger(identity.id) || identity.id < 1 || identity.role !== "customer") return null;
	const bytes = new TextEncoder().encode("capture.search.v1:" + identity.id);
	const hash = await crypto.subtle.digest("SHA-256", bytes);
	return (
		"capture.search.v1." + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("")
	);
}

export function readHistory(key) {
	if (!key) return [];
	try {
		const rows = JSON.parse(localStorage.getItem(key) || "[]");
		if (!Array.isArray(rows)) return [];
		return rows.slice(0, limit).flatMap((row) => {
			const query = searchTerm(row?.query);
			return query ? [{ query, category: searchCategory(row.category) }] : [];
		});
	} catch {
		return [];
	}
}

export function writeHistory(key, rows) {
	if (!key) return;
	try {
		if (rows.length) localStorage.setItem(key, JSON.stringify(rows.slice(0, limit)));
		else localStorage.removeItem(key);
	} catch {
		// Searching still works with storage disabled.
	}
}

export function addHistory(rows, entry) {
	return [
		entry,
		...rows.filter(
			(row) => row.query.toLowerCase() !== entry.query.toLowerCase() || row.category !== entry.category,
		),
	].slice(0, limit);
}
