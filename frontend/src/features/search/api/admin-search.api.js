import { request } from "../../../services/api/client.js";

const groupLabels = {
	providers: "Providers",
	users: "Users",
	bookings: "Bookings",
	categories: "Categories",
	spaces: "Spaces",
	services: "Services",
	packages: "Packages",
	payments: "Payments",
};

const recordTypes = Object.keys(groupLabels).filter((type) => type !== "payments");

export function canSearchAdmin(term) {
	const length = [...term].length;
	return /^[1-9]$/.test(term) || (length >= 2 && length <= 100);
}

export function parseRecordSearch(input) {
	const payment = /^payment:/i.test(input);
	const term = (payment ? input.slice("payment:".length) : input).trim();
	return { term, payment, valid: canSearchAdmin(term) };
}

export function searchAdmin(term, payment, signal) {
	const query = new URLSearchParams({ q: term, limit: "4" });
	for (const type of payment ? ["payments"] : recordTypes) query.append("types[]", type);
	return request("/api/admin/search?" + query, { signal });
}

export function getSearchGroups(data, resolvePath, payment = false) {
	const expected = payment ? ["payments"] : recordTypes;
	return Object.entries(data?.groups ?? {}).flatMap(([type, group]) => {
		if (!expected.includes(type) || !Array.isArray(group?.items)) return [];
		const label = groupLabels[type];
		const items = group.items.flatMap((item) => {
			const path = item?.destination?.path;
			if (
				typeof path !== "string" ||
				/[?#]/.test(path) ||
				typeof item.label !== "string" ||
				!["string", "number"].includes(typeof item.id)
			)
				return [];
			const pathname = resolvePath(path);
			if (!pathname) return [];
			const filters = new URLSearchParams();
			for (const [key, value] of Object.entries(item.destination.filters ?? {})) {
				if (["string", "number", "boolean"].includes(typeof value)) filters.set(key, value);
			}
			const search = filters.toString();
			return [
				{
					id: type + ":" + item.id,
					label: item.label,
					status: typeof item.status === "string" ? item.status : "",
					to: { pathname, search: search ? "?" + search : "" },
				},
			];
		});
		return items.length ? [{ type, label, items, hasMore: group.has_more === true }] : [];
	});
}
