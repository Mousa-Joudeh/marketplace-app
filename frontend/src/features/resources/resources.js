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
		const order = id.endsWith("_at")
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
		singularTitle: "Provider",
		columns: ["display_name", "city", "approval_status", "created_at"],
		filters: [["account_status", choices("active suspended")]],
		searchFields: ["display_name", "city"],
	},
	users: {
		title: "Users",
		singularTitle: "User",
		columns: ["name", "email", "role", "status"],
		filters: [["role", choices("customer provider admin")], status("active suspended")],
		searchFields: ["name", "email"],
	},
	categories: {
		title: "Categories",
		singularTitle: "Category",
		columns: ["name", "slug", "is_active", "sort_order"],
		filters: [status("active inactive"), ["parent_id", "text"]],
		searchFields: ["name", "slug"],
	},
	spaces: { title: "Spaces", singularTitle: "Space", columns: [...catalogFields, "hourly_rate"], filters: catalog },
	services: { title: "Services", singularTitle: "Service", columns: [...catalogFields, "price"], filters: catalog },
	packages: { title: "Packages", singularTitle: "Package", columns: [...catalogFields, "price"], filters: catalog },
	bookings: {
		title: "Bookings",
		singularTitle: "Booking",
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
		singularTitle: "Payment",
		columns: ["reference", "method", "status", "transaction_type", "amount", "currency"],
		filters: [["method", choices("cash cliq stripe")], status(), ["transaction_type", choices("charge refund")]],
		searchFields: ["reference", "booking.reference"],
		searchLimit: 64,
	},
	reviews: {
		title: "Reviews",
		singularTitle: "Review",
		columns: ["title", "rating", "status", "booking.reference"],
		filters: [status("published hidden"), ["rating", choices("1 2 3 4 5")]],
		searchFields: ["title", "booking.reference"],
		searchLimit: 160,
	},
};

export const searchable = ["providers", "users", "bookings", "categories", "spaces", "services", "packages"];
const accountStatuses = choices("active suspended");
const categoryStatuses = choices("active inactive");
const listingStatuses = choices("draft published hidden");
const listingFilters = [
	["provider_id", "number", "Provider ID"],
	["category_id", "number", "Category ID"],
	["eligibility", [{ value: "eligible_published", label: "Eligible published" }], "Publication eligibility"],
];

function listingManagement(title, fields, totalMetric, eligibleMetric) {
	const columns = ["title", "provider_profile.display_name", "category.name", ...fields, "status", "created_at"];
	return {
		tabs: [{ value: "", label: "All " + title.toLowerCase() }, ...listingStatuses],
		filters: listingFilters,
		searchHint: "Title or slug",
		columns,
		exportColumns: columns,
		metrics: [
			{
				label: "Total " + title.toLowerCase(),
				definition: "All listings across publication statuses.",
				id: totalMetric,
			},
			{
				label: "Published " + title.toLowerCase(),
				definition: "Listings with published status.",
				status: "published",
			},
			{
				label: "Eligible published " + title.toLowerCase(),
				definition: "Published listings with an approved, active provider and an active category.",
				id: eligibleMetric,
			},
			{ label: "Draft " + title.toLowerCase(), definition: "Listings with draft status.", status: "draft" },
		],
	};
}

const bookingStatuses = choices("pending confirmed completed cancelled rejected");
const paymentTypes = [
	{ value: "charge", label: "Charges" },
	{ value: "refund", label: "Refunds" },
];
const reviewStatuses = choices("published hidden");

export const managementResources = {
	users: {
		tabs: [{ value: "", label: "All users" }, ...accountStatuses],
		filters: [["role", choices("customer provider admin"), "Role"]],
		searchHint: "Name or email",
		columns: ["name", "email", "role", "status", "created_at"],
		exportColumns: ["name", "role", "status", "created_at"],
		metrics: [
			{ label: "Total users", definition: "All current accounts across roles and statuses.", status: "" },
			{ label: "Active users", definition: "Current accounts with active status.", status: "active" },
			{
				label: "New customers",
				id: "new_customer_accounts",
				definition: "Current customer accounts created during the reporting period.",
				period: true,
				trend_chart_id: "customer_growth_trend",
			},
			{
				label: "Returning customers",
				id: "returning_customers",
				definition: "Customers who booked during the period and had booked before it.",
				period: true,
			},
		],
	},
	categories: {
		tabs: [{ value: "", label: "All categories" }, ...categoryStatuses],
		filters: [["parent_id", "text", "Parent category"]],
		searchHint: "Name or slug",
		columns: ["name", "slug", "parent_id", "is_active", "sort_order"],
		exportColumns: ["name", "slug", "parent_id", "is_active", "sort_order"],
		metrics: [
			{ label: "Total categories", definition: "All current categories.", status: "" },
			{ label: "Active categories", definition: "Current categories marked active.", status: "active" },
			{ label: "Inactive categories", definition: "Current categories marked inactive.", status: "inactive" },
		],
	},
	spaces: listingManagement("Spaces", ["hourly_rate", "daily_rate"], "spaces_total", "eligible_published_spaces"),
	services: listingManagement("Services", ["price", "pricing_unit"], "services_total", "eligible_published_services"),
	packages: listingManagement("Packages", ["price"], undefined, "eligible_published_packages"),
	bookings: {
		ignoreRedundantStatusFilter: true,
		tabs: [{ value: "", label: "All bookings" }, ...bookingStatuses],
		filters: [
			["provider_id", "number", "Provider ID"],
			["date_from", "date", "Starts from"],
			["date_to", "date", "Starts through"],
		],
		searchHint: "Booking reference",
		columns: [...resources.bookings.columns.slice(0, 5), "ends_at", "total_amount", "currency", "created_at"],
		exportColumns: ["reference", "status", "starts_at", "ends_at", "total_amount", "currency", "created_at"],
		metrics: [
			{ label: "Total bookings", id: "bookings_total", definition: "All booking records across statuses." },
			{
				label: "New bookings",
				id: "new_bookings",
				definition: "Bookings created during the reporting period.",
				period: true,
				trend_chart_id: "new_bookings_trend",
			},
			{
				label: "Pending bookings",
				id: "pending_bookings",
				definition: "Bookings currently awaiting a provider decision.",
			},
			{
				label: "Upcoming pending",
				id: "upcoming_pending_bookings",
				definition: "Pending bookings scheduled to start within 24 hours.",
			},
		],
	},
	payments: {
		ignoreRedundantStatusFilter: true,
		tabField: "transaction_type",
		tabs: [{ value: "", label: "All transactions" }, ...paymentTypes],
		filters: [
			["method", choices("cash cliq stripe"), "Method"],
			["status", "text", "Status"],
		],
		searchHint: "Transaction or booking reference",
		columns: [
			"reference",
			"booking.reference",
			"transaction_type",
			"method",
			"amount",
			"currency",
			"status",
			"paid_at",
			"created_at",
		],
		exportColumns: [
			"reference",
			"booking.reference",
			"transaction_type",
			"method",
			"amount",
			"currency",
			"status",
			"paid_at",
			"created_at",
		],
		metrics: [
			{ label: "Total transactions", definition: "All transaction records, regardless of settlement status." },
			{ label: "Charge transactions", definition: "Charge records across all statuses.", status: "charge" },
			{ label: "Refund transactions", definition: "Refund records across all statuses.", status: "refund" },
		],
	},
	reviews: {
		ignoreRedundantStatusFilter: true,
		tabs: [{ value: "", label: "All reviews" }, ...reviewStatuses],
		filters: [["rating", choices("1 2 3 4 5"), "Rating"]],
		searchHint: "Title or booking reference",
		columns: [...resources.reviews.columns, "is_anonymous", "created_at"],
		exportColumns: ["booking.reference", "rating", "status", "is_anonymous", "created_at"],
		metrics: [
			{ label: "Total reviews", definition: "All review records across visibility states." },
			{ label: "Published reviews", definition: "Reviews with published visibility.", status: "published" },
			{ label: "Hidden reviews", definition: "Reviews with hidden visibility.", status: "hidden" },
			{
				label: "Average rating",
				definition:
					"Overall rating across all published and hidden reviews, weighted by the number of reviews at each rating.",
				average: true,
			},
		],
	},
};
export const managementPeriodKeys = ["marketplace_metric", "period_from", "period_before"];

export function readManagementFilters(kind, params) {
	const config = managementResources[kind];
	const tabField = config.tabField ?? "status";
	const requestedStatus = params.get(config.tabField ? "tab" : "status");
	const status = config.tabs.some((tab) => tab.value === requestedStatus) ? requestedStatus : "";
	const filters = {};
	const statusFilter = params.get(config.tabField ?? "status_filter");
	if (
		statusFilter &&
		(!config.ignoreRedundantStatusFilter || statusFilter !== status) &&
		config.tabs.some((tab) => tab.value === statusFilter)
	) {
		filters[tabField] = statusFilter;
	}
	const search = params
		.get("search")
		?.trim()
		.slice(0, resources[kind].searchLimit ?? 100);
	if (search) filters.search = search;
	for (const [name, options] of config.filters) {
		const value = params.get(name);
		if (!value) continue;
		const valid = Array.isArray(options)
			? options.some((option) => option.value === value)
			: name === "status"
				? value.length <= 255
				: options === "date"
					? /^\d{4}-\d{2}-\d{2}$/.test(value)
					: /^[1-9]\d{0,18}$/.test(value) || (name === "parent_id" && value === "root");
		if (valid) filters[name] = value;
	}
	const [metric, from, before] = managementPeriodKeys.map((key) => params.get(key));
	if (
		kind === "users" &&
		["new_customer_accounts", "booking_customers", "returning_customers"].includes(metric) &&
		from &&
		before
	) {
		Object.assign(filters, { marketplace_metric: metric, period_from: from, period_before: before });
	}
	if (kind === "bookings") {
		for (const [first, second] of [
			["created_from", "created_before"],
			["pending_scope", "pending_as_of"],
		]) {
			if (params.get(first) && params.get(second)) {
				filters[first] = params.get(first);
				filters[second] = params.get(second);
			}
		}
	}
	return { filters, status };
}

export function managementTabState(value, status, filters, tabField = "status") {
	const selected = value === status;
	const applied = selected ? { ...filters } : {};
	if (value) applied[tabField] = value;
	return {
		filters: applied,
		showIndicator: selected && Object.keys(filters).some((name) => name !== "search"),
		noMatches: Boolean(
			selected &&
			value &&
			((filters[tabField] && filters[tabField] !== value) || (filters.pending_scope && value !== "pending")),
		),
	};
}

export function managementResetParams(status, size, tabParam = "status") {
	const next = new URLSearchParams();
	if (status) next.set(tabParam, status);
	if (size !== 15) next.set("size", String(size));
	return next;
}

export function managementWindowKey(status, applied, page, size) {
	return JSON.stringify([status, applied, page, size]);
}

export function readManagementPage(response) {
	if (
		!Array.isArray(response?.data) ||
		!Number.isSafeInteger(response.total) ||
		response.total < response.data.length ||
		!Number.isSafeInteger(response.last_page) ||
		response.last_page < 1
	) {
		throw new Error("The server returned an unexpected record list.");
	}
	return response;
}

export function managementColumnLabel(kind, key) {
	if (key === "total_amount" && kind === "bookings") return "Booked amount";
	if (key === "created_at") return kind === "users" ? "Registered" : "Created";
	return { is_active: "Status", parent_id: "Parent category" }[key] ?? columnLabel(key);
}

export async function readRecordDataset(load) {
	const first = await load(1);
	const rows = new Map(first.data.map((row) => [String(row.id), row]));
	for (let start = 2; start <= first.last_page; start += 4) {
		const pages = await Promise.all(
			Array.from({ length: Math.min(4, first.last_page - start + 1) }, (_, index) => load(start + index)),
		);
		for (const page of pages) {
			for (const row of page.data) rows.set(String(row.id), row);
		}
	}
	return [...rows.values()];
}

export function readManagementSort(kind, params) {
	const defaultSort = kind === "categories" ? { id: "sort_order", desc: false } : { id: "created_at", desc: true };
	const id = params.get("sort");
	const direction = params.get("direction");
	return {
		defaultSort,
		sorting:
			managementResources[kind].columns.includes(id) && ["asc", "desc"].includes(direction)
				? { id, desc: direction === "desc" }
				: defaultSort,
	};
}

const numericManagementColumns = new Set([
	"sort_order",
	"hourly_rate",
	"daily_rate",
	"price",
	"is_active",
	"amount",
	"total_amount",
	"rating",
]);

export function managementSortedPage(rows, id, desc, page, size) {
	const sorted = rows.toSorted((left, right) => {
		const first = valueAt(left, id);
		const second = valueAt(right, id);
		if (first == null || second == null) return Number(first == null) - Number(second == null);
		const order = id.endsWith("_at")
			? (Date.parse(first) || 0) - (Date.parse(second) || 0)
			: numericManagementColumns.has(id)
				? Number(first) - Number(second)
				: providerCollator.compare(first, second);
		return desc ? -order : order;
	});
	const offset = (page - 1) * size;
	const data = sorted.slice(offset, offset + size);
	return {
		data,
		total: sorted.length,
		current_page: page,
		last_page: Math.max(1, Math.ceil(sorted.length / size)),
		from: data.length ? offset + 1 : null,
		to: data.length ? offset + data.length : null,
	};
}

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
export async function moderateReviewBatch(attempts, results, write) {
	const outcomes = new Map(results.map((row) => [row.id, row]));
	for (const row of attempts) {
		try {
			await write(row.id);
			outcomes.set(row.id, { id: row.id, title: recordTitle(row), message: "Updated", success: true });
		} catch (error) {
			outcomes.set(row.id, {
				id: row.id,
				title: recordTitle(row),
				message: error.message,
				success: false,
				retryable: ![401, 403, 404, 409, 422].includes(error.status),
			});
		}
	}
	return [...outcomes.values()];
}

export function averageReviewRating(total, counts) {
	if (
		!Number.isSafeInteger(total) ||
		total <= 0 ||
		counts.length !== 5 ||
		counts.some((count) => !Number.isSafeInteger(count) || count < 0) ||
		counts.reduce((sum, count) => sum + count, 0) !== total
	)
		return null;
	return counts.reduce((sum, count, index) => sum + count * (index + 1), 0) / total;
}

export function formatRecordedAmount(value, currency) {
	if (value == null || value === "" || !Number.isFinite(Number(value))) return formatValue(value);
	if (!/^[A-Z]{3}$/.test(currency ?? "")) return formatValue(value);
	return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "code" }).format(
		Number(value),
	);
}

export const recordTitle = (row) => row.display_name ?? row.name ?? row.title ?? row.reference ?? "Record #" + row.id;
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
