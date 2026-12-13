import { catalogChoices, catalogDefinitions, catalogSorts } from "./catalog-types.js";

export const catalogPageSize = 15;
const titleFields = { search: 100, city: 100, category: 255, included_space: 255, included_service: 255 };

export function isPriceSort(sort) {
	return sort === "price" || sort === "-price";
}

function decimal(value, max, precision) {
	const pattern = new RegExp("^\\d+(?:\\.\\d{1," + precision + "})?$");
	return pattern.test(value ?? "") && Number(value) <= max ? value : "";
}

export function parseCatalogQuery(kind, params) {
	const definition = catalogDefinitions[kind];
	const query = {};
	for (const field of ["search", ...definition.filters]) {
		const input = params.get(field)?.trim() ?? "";
		let value;
		if (titleFields[field]) value = input.slice(0, titleFields[field]);
		else if (field === "amenities") {
			value = [
				...new Set(
					params
						.getAll("amenities[]")
						.map((item) => item.trim())
						.filter((item) => item && item.length <= 120),
				),
			].slice(0, 10);
			if (!value.length) continue;
		} else if (field === "min_capacity")
			value = /^\d{1,6}$/.test(input) && +input >= 1 && +input <= 100000 ? input : "";
		else if (field === "min_price" || field === "max_price") value = decimal(input, 999999999.999, 3);
		else if (field === "min_rating") value = +input >= 1 ? decimal(input, 5, 2) : "";
		else value = catalogChoices[field]?.includes(input) ? input : "";
		if (value) query[field] = value;
	}

	if (
		(definition.unit && !query[definition.unit]) ||
		(query.min_price && query.max_price && +query.min_price > +query.max_price)
	) {
		delete query.min_price;
		delete query.max_price;
	}
	const sort = params.get("sort");
	if (
		catalogSorts.includes(sort) &&
		sort !== "newest" &&
		(!isPriceSort(sort) || !definition.unit || query[definition.unit])
	) {
		query.sort = sort;
	}
	const page = params.get("page");
	if (/^[1-9]\d{0,3}$/.test(page ?? "") && +page > 1 && +page <= 1000) query.page = +page;
	return query;
}

function serialize(query) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		if (Array.isArray(value)) value.forEach((item) => params.append(key + "[]", item));
		else if (value != null && value !== "") params.set(key, String(value));
	}
	return params;
}

export function updateCatalogQuery(kind, current, patch) {
	const next = { ...parseCatalogQuery(kind, current), ...patch, page: patch.page };
	return serialize(parseCatalogQuery(kind, serialize(next)));
}

export function catalogApiQuery(query, language) {
	const params = serialize(query);
	if (query.price_unit && !query.min_price && !query.max_price && !isPriceSort(query.sort))
		params.set("min_price", "0");
	params.set("lang", language === "ar" ? "ar" : "en");
	params.set("per_page", String(catalogPageSize));
	params.set("image_limit", "5");
	return params.toString();
}
