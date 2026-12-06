export const catalogLabels = {
	spaces: ["Space", "Spaces"],
	services: ["Service", "Services"],
	equipment: ["Equipment item", "Equipment"],
	packages: ["Package", "Packages"],
};
const units = [
	["fixed", "Fixed price"],
	["hourly", "Hourly"],
];
const modes = [
	["remote", "Remote"],
	["onsite", "On-site"],
	["customer_location", "Customer location"],
];

function field(name, label, kind, options = {}) {
	return { name, label, kind, ...options };
}
const text = (name, label, maxLength, required = false) => field(name, label, "text", { maxLength, required });
const area = (name, label, maxLength = 5000, required = false) =>
	field(name, label, "textarea", { maxLength, required });
const amount = (name, label, min = 0.001, required = false) =>
	field(name, label, "decimal", { min, max: 999999999.999, step: 0.001, required });
const whole = (name, label, min, max, required = false) => field(name, label, "integer", { min, max, required });
const minutes = (name, label) => whole(name, label, 1, 1440);
const list = (name, label, itemLimit) => field(name, label, "list", { itemLimit });
const bookings = [
	minutes("min_booking_minutes", "Minimum booking minutes"),
	minutes("max_booking_minutes", "Maximum booking minutes"),
];
const delivery = [
	whole("booking_lead_time_hours", "Booking lead time in hours", 0, 8760),
	whole("delivery_turnaround_days", "Delivery turnaround in days", 0, 365),
	whole("revision_limit", "Revision limit", 0, 1000),
];

export const fieldGroups = {
	spaces: [
		[
			"Location and capacity",
			[
				text("address", "Address", 255, true),
				text("city", "City", 120, true),
				text("district", "District", 120),
				field("latitude", "Latitude", "decimal", { min: -90, max: 90, step: 0.000001 }),
				field("longitude", "Longitude", "decimal", { min: -180, max: 180, step: 0.000001 }),
				whole("capacity", "Guest capacity", 1, 100000, true),
				field("area_sqm", "Area (m²)", "decimal", { min: 0.01, max: 99999999.99, step: 0.01 }),
				list("amenities", "Amenities", 120),
			],
		],
		[
			"Price and booking length",
			[amount("hourly_rate", "Hourly price (JOD)"), amount("daily_rate", "Daily price (JOD)"), ...bookings],
		],
		[
			"Guest instructions",
			[area("house_rules", "House rules"), area("check_in_instructions", "Check-in instructions")],
		],
	],
	services: [
		[
			"Delivery and price",
			[
				text("service_kind", "Service kind", 120, true),
				field("location_mode", "Delivery mode", "select", { options: modes, required: true }),
				field("pricing_unit", "Pricing unit", "select", { options: units, required: true }),
				amount("price", "Price (JOD)", 0.001, true),
				field("is_addon_only", "Available only as an add-on", "boolean"),
			],
		],
		[
			"Scope of work",
			[
				area("deliverables", "Deliverables"),
				area("scope_limits", "Scope limits"),
				area("client_requirements", "Client requirements"),
			],
		],
		["Timing", [minutes("estimated_duration_minutes", "Estimated duration in minutes"), ...bookings, ...delivery]],
	],
	equipment: [
		[
			"Inventory and price",
			[
				whole("stock_quantity", "Total stock", 0, 100000, true),
				whole("out_of_service_quantity", "Out of service", 0, 100000),
				amount("addon_price", "Add-on price (JOD)", 0, true),
				text("inventory_code", "Inventory code", 100),
			],
		],
		[
			"Equipment details",
			[
				text("brand", "Brand", 120),
				text("model", "Model", 160),
				list("specifications", "Specifications", 255),
				area("usage_notes", "Usage notes"),
			],
		],
	],
	packages: [
		[
			"Offer and price",
			[
				amount("price", "Package price (JOD)", 0.001, true),
				area("deliverables", "Deliverables", 5000, true),
				area("scope_limits", "Scope limits"),
				area("client_requirements", "Client requirements"),
			],
		],
		[
			"Timing and audience",
			[
				minutes("session_duration_minutes", "Session duration in minutes"),
				whole("max_participants", "Maximum participants", 1, 100000),
				...delivery,
				field("bookable_from", "Bookable from (Amman)", "datetime"),
				field("bookable_until", "Bookable until (Amman)", "datetime"),
			],
		],
	],
};

export const baseFields = [text("title", "Title", 255, true), area("description", "Description")];
export const money = new Intl.NumberFormat(undefined, { style: "currency", currency: "JOD" }).format;
export const catalogSorts = [
	["-created_at", "Newest first"],
	["created_at", "Oldest first"],
	["-updated_at", "Recently updated"],
	["updated_at", "Least recently updated"],
	["title", "Title A–Z"],
	["-title", "Title Z–A"],
];
export const catalogStatuses = [
	["", "All statuses"],
	["draft", "Draft"],
	["published", "Published"],
	["hidden", "Hidden"],
];
export const stock = (item) =>
	Math.max(0, Number(item.stock_quantity ?? 0) - Number(item.out_of_service_quantity ?? 0));

export function catalogFilters(params) {
	const rawPage = Number(params.get("page"));
	const perPage = Number(params.get("per_page"));
	const category = params.get("category_id");
	const selectedSort = params.get("sort");
	const status = params.get("status");
	return {
		search: (params.get("search") ?? "").trim().slice(0, 100),
		status: catalogStatuses.some(([value]) => value === status) ? status : "",
		category_id: /^\d+$/.test(category ?? "") && Number(category) > 0 ? category : "",
		sort: catalogSorts.some(([value]) => value === selectedSort) ? selectedSort : "-created_at",
		page: Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 10000) : 1,
		per_page: [10, 15, 25, 50].includes(perPage) ? perPage : 15,
	};
}

export function optionalField(value) {
	return typeof value === "string" ? value.trim() || null : value;
}

export function catalogPayload(type, record, values, category, timeParser) {
	const fields = [...baseFields, ...fieldGroups[type].flatMap(([, group]) => group)];
	const result = {};
	for (const { name, kind, itemLimit } of fields) {
		if (kind === "list") {
			const items = String(values[name] ?? "")
				.split("\n")
				.map((item) => item.trim())
				.filter(Boolean);
			if (items.length > 50 || items.some((item) => item.length > itemLimit)) {
				throw new Error("Use up to 50 entries and keep each entry within " + itemLimit + " characters.");
			}
			result[name] = items.length ? items : null;
		} else if (kind === "boolean") result[name] = values[name] === "on";
		else if (kind === "datetime") result[name] = values[name] ? timeParser(values[name]) : null;
		else if (kind === "integer" && values[name]) result[name] = Number(values[name]);
		else if (name === "out_of_service_quantity") result[name] = 0;
		else result[name] = optionalField(values[name]);
	}
	if (category && String(category) !== String(record?.category_id ?? "")) result.category_id = category;
	if (!record && !result.category_id) throw new Error("Select an active category.");
	if (type === "services") result.space_id = result.location_mode === "onsite" ? values.space_id || null : null;
	if (type === "spaces" && result.hourly_rate == null && result.daily_rate == null)
		throw new Error("Set an hourly or daily price.");
	if (type === "equipment" && result.out_of_service_quantity > result.stock_quantity)
		throw new Error("Out-of-service quantity cannot exceed total stock.");
	return result;
}

export function compositionPayload(type, rows) {
	if (rows.length > 50 || (type === "packages" && !rows.some((row) => !row.is_optional))) {
		throw new Error("Include at least one item in a package, with up to 50 total items.");
	}
	const seen = new Set();
	return rows.map((row, sort_order) => {
		const key = row.type + ":" + row.id + ":" + row.is_optional;
		if (!row.id || seen.has(key))
			throw new Error("Select a resource for every row and remove duplicate items in the same group.");
		seen.add(key);
		const addon_price = row.is_optional ? (optionalField(row.addon_price) ?? null) : null;
		const addon_pricing_unit = addon_price != null ? row.addon_pricing_unit || null : null;
		if (addon_price != null && !addon_pricing_unit)
			throw new Error("Choose a pricing unit for each paid optional item.");
		const result = {
			id: row.id,
			quantity: row.type === "equipment" ? Number(row.quantity) : 1,
			is_optional: row.is_optional,
			addon_price,
			addon_pricing_unit,
			notes: optionalField(row.notes) ?? null,
			sort_order,
		};
		if (type === "packages")
			Object.assign(result, {
				type: row.type,
				duration_minutes: row.duration_minutes ? Number(row.duration_minutes) : null,
			});
		return result;
	});
}
