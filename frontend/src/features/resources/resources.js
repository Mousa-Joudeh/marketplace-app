const choices = (values) => values.split(" ").map((value) => ({ value, label: label(value) }));
export const label = (value) =>
	String(value)
		.replaceAll("_", " ")
		.replace(/^./, (letter) => letter.toUpperCase());
const status = (values) => ["status", values ? choices(values) : "text"];
const catalog = [status(), ["provider_id", "number"], ["category_id", "number"]];
const catalogFields = ["title", "status", "provider_profile.display_name", "category.name"];

export const providerTabs = [{ value: "all", label: "All providers" }, ...choices("approved pending rejected draft")];

export const providerDrilldowns = {
	new_provider_profiles: { label: "New provider profiles", period: true },
	providers_receiving_bookings: { label: "Providers receiving bookings", period: true },
	approved_active_providers: { label: "Approved and active" },
	providers_without_published_listings: { label: "Providers without published listings" },
};

export function providerListFilters(params) {
	const tab = params.get("status");
	const status = providerTabs.some(({ value }) => value === tab) ? tab : "all";
	const search = params.get("search")?.trim().slice(0, 100);
	const accountStatus = params.get("account_status");
	const approvalStatus = params.get("approval_status");
	const metric = params.get("marketplace_metric");
	const periodFrom = params.get("period_from");
	const periodBefore = params.get("period_before");
	const drilldown = Object.hasOwn(providerDrilldowns, metric) ? providerDrilldowns[metric] : null;

	return {
		status,
		...(search && { search }),
		...(providerTabs.some(({ value }) => value !== "all" && value === approvalStatus) && {
			approval_status: approvalStatus,
		}),
		...(["active", "suspended"].includes(accountStatus) && { account_status: accountStatus }),
		...(drilldown &&
			(!drilldown.period || (periodFrom && periodBefore)) && {
				marketplace_metric: metric,
				...(drilldown.period && { period_from: periodFrom, period_before: periodBefore }),
			}),
	};
}

const providerCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function providerRecordPage(rows, filters, sorting, page, size, accountIds) {
	const search = filters.search?.toLocaleLowerCase();
	const matching = rows.filter(
		(row) =>
			(filters.status === "all" || row.approval_status === filters.status) &&
			(!filters.approval_status || row.approval_status === filters.approval_status) &&
			(!accountIds || accountIds.has(String(row.id))) &&
			(!search || [row.display_name, row.city].some((value) => value?.toLocaleLowerCase().includes(search))),
	);
	const { id, desc } = sorting;
	matching.sort((left, right) => {
		const order =
			id === "created_at"
				? (Date.parse(left.created_at) || 0) - (Date.parse(right.created_at) || 0)
				: providerCollator.compare(left[id] ?? "", right[id] ?? "");
		return desc ? -order : order;
	});
	const total = matching.length;
	const offset = (page - 1) * size;
	const data = matching.slice(offset, offset + size);
	return {
		data,
		total,
		current_page: page,
		last_page: Math.max(1, Math.ceil(total / size)),
		from: data.length ? offset + 1 : null,
		to: data.length ? offset + data.length : null,
	};
}

export function providerInitials(name) {
	const words = name.trim().split(/\s+/u).filter(Boolean);
	return (
		[words[0], words.length > 1 ? words.at(-1) : null]
			.filter(Boolean)
			.map((word) => Array.from(word)[0])
			.join("")
			.toLocaleUpperCase() || "?"
	);
}

const signedProviderCount = new Intl.NumberFormat(undefined, { signDisplay: "exceptZero" });
const providerPercent = new Intl.NumberFormat(undefined, {
	style: "percent",
	maximumFractionDigits: 2,
	signDisplay: "exceptZero",
});

export function providerComparison(comparison) {
	if (Number.isFinite(comparison?.percent_change)) return providerPercent.format(comparison.percent_change / 100);
	if (Number.isFinite(comparison?.absolute_change)) return signedProviderCount.format(comparison.absolute_change);
	return null;
}

export const resources = {
	providers: {
		title: "Providers",
		columns: ["display_name", "city", "approval_status", "created_at"],
		filters: [["account_status", choices("active suspended")]],
		searchFields: ["display_name", "city"],
	},
	users: {
		title: "Users",
		columns: ["name", "email", "role", "status"],
		filters: [["role", choices("customer provider admin")], status("active suspended")],
		searchFields: ["name", "email"],
	},
	categories: {
		title: "Categories",
		columns: ["name", "slug", "is_active", "sort_order"],
		filters: [status("active inactive"), ["parent_id", "text"]],
		searchFields: ["name", "slug"],
	},
	spaces: { title: "Spaces", columns: [...catalogFields, "hourly_rate"], filters: catalog },
	services: { title: "Services", columns: [...catalogFields, "price"], filters: catalog },
	packages: { title: "Packages", columns: [...catalogFields, "price"], filters: catalog },
	bookings: {
		title: "Bookings",
		columns: [
			"reference",
			"status",
			"customer.name",
			"provider_profile.display_name",
			"starts_at",
			"total_amount",
			"currency",
		],
		filters: [status(), ["provider_id", "number"], ["date_from", "date"], ["date_to", "date"]],
		searchFields: ["reference"],
		searchLimit: 32,
	},
	payments: {
		title: "Payments",
		columns: ["reference", "method", "status", "transaction_type", "amount", "currency"],
		filters: [["method", choices("cash cliq stripe")], status(), ["transaction_type", choices("charge refund")]],
		searchFields: ["reference", "booking.reference"],
		searchLimit: 64,
	},
	reviews: {
		title: "Reviews",
		columns: ["title", "rating", "status", "booking.reference"],
		filters: [status("published hidden"), ["rating", choices("1 2 3 4 5")]],
		searchFields: ["title", "booking.reference"],
		searchLimit: 160,
	},
};

export const searchable = ["providers", "users", "bookings", "categories", "spaces", "services", "packages"];
export const resourceDescriptions = {
	providers: {
		list: "Manage provider accounts, applications and marketplace participation.",
		detail: "View this provider’s public information and approval status.",
	},
	users: {
		list: "Find customer and provider accounts and manage their access.",
		detail: "View this account’s contact information, role, and access status.",
	},
	categories: {
		list: "Organize marketplace listings by creating and managing categories.",
		detail: "Review this category’s settings and place in the catalog.",
	},
	spaces: {
		list: "Browse production spaces and manage their visibility.",
		detail: "Review this space’s rates, facilities, and publishing status.",
	},
	services: {
		list: "Browse production services and manage their visibility.",
		detail: "Review this service’s pricing, scope, and publishing status.",
	},
	packages: {
		list: "Browse production packages and manage their visibility.",
		detail: "Review this package’s pricing, deliverables, and publishing status.",
	},
	bookings: {
		list: "Find reservations and review their dates, status, and totals.",
		detail: "Review this reservation’s schedule, participants, and charges.",
	},
	payments: {
		list: "Look up payment transactions and track their status.",
		detail: "Review this transaction’s amount, method, and linked booking.",
	},
	reviews: {
		list: "Read customer reviews and manage their visibility.",
		detail: "Read this customer’s feedback and review its moderation status.",
	},
};
export const valueAt = (record, key) => key.split(".").reduce((value, part) => value?.[part], record);
const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });

export function formatValue(value, key = "") {
	if (value == null || value === "") return "—";
	if (typeof value === "boolean") return value ? "Yes" : "No";
	if (key.endsWith("_at") && typeof value === "string" && Number.isFinite(Date.parse(value))) {
		return dateTime.format(new Date(value));
	}
	return String(value);
}
export const recordTitle = (row) => row.display_name ?? row.name ?? row.title ?? row.reference;
export const columnLabel = (key) =>
	({
		"customer.name": "Customer",
		"provider_profile.display_name": "Provider",
		"category.name": "Category",
		"booking.reference": "Booking reference",
		is_active: "Active",
	})[key] ?? label(key);

export function resourcePath(type) {
	return "/api/admin/" + (["spaces", "services", "packages"].includes(type) ? "catalog/" : "") + type;
}
