export const catalogSorts = ["newest", "title", "-title", "price", "-price", "rating", "-rating"];

const common = ["category", "city"];
export const catalogDefinitions = {
	spaces: {
		filters: [...common, "price_unit", "min_price", "max_price", "min_capacity", "amenities", "min_rating"],
		unit: "price_unit",
	},
	services: {
		filters: [...common, "location_mode", "pricing_unit", "min_price", "max_price", "provider_type", "min_rating"],
		unit: "pricing_unit",
	},
	packages: { filters: [...common, "min_price", "max_price", "min_rating", "included_space", "included_service"] },
};

export const catalogChoices = {
	price_unit: ["hourly", "daily"],
	pricing_unit: ["fixed", "hourly"],
	location_mode: ["remote", "onsite", "customer_location"],
	provider_type: ["creative", "company"],
	min_rating: ["3", "4", "4.5"],
};

function number(value) {
	return value != null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
}

export function catalogCardFields(kind, listing, t, language) {
	const locale = language === "ar" ? "ar-JO" : "en-JO";
	const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
	const money = new Intl.NumberFormat(locale, { style: "currency", currency: "JOD", maximumFractionDigits: 3 });
	const label = (key) => t("customerCatalog.fields." + key);
	const choice = (key) => t("customerCatalog.options." + key);
	const detail = listing.details ?? {};
	const price = listing.pricing ?? {};
	const fields = [];
	const positive = (key, value, suffix = "") => {
		const parsed = number(value);
		if (parsed > 0) fields.push([label(key), format.format(parsed) + suffix, key]);
	};
	const rate = (unit, value) => {
		const parsed = number(value);
		if (price.currency === "JOD" && parsed > 0) fields.push([choice(unit), money.format(parsed), "price"]);
	};

	if (kind === "spaces") {
		const location = [detail.city, detail.district].filter(Boolean).join(" · ");
		if (location) fields.push([label("city"), location, "city"]);
		positive("capacity", detail.capacity);
		positive("area", detail.area_sqm, " " + label("squareMeters"));
		rate("hourly", price.hourly_rate);
		rate("daily", price.daily_rate);
	}
	if (kind === "services") {
		if (catalogChoices.location_mode.includes(detail.location_mode)) {
			fields.push([label("location_mode"), choice(detail.location_mode), "location_mode"]);
		}
		if (catalogChoices.pricing_unit.includes(price.unit)) rate(price.unit, price.price);
		positive("duration", detail.estimated_duration_minutes, " " + label("minutes"));
	}
	if (kind === "packages") {
		rate("fixed", price.price);
		const summary = ["spaces", "services", "equipment"]
			.filter((type) => number(listing.component_summary?.[type]) > 0)
			.map((type) =>
				t("customerCatalog.components." + type, { value: format.format(listing.component_summary[type]) }),
			);
		if (summary.length) fields.push([label("components"), summary.join(" · "), "components"]);
		positive("duration", detail.session_duration_minutes, " " + label("minutes"));
		positive("participants", detail.max_participants);
	}
	return fields;
}
