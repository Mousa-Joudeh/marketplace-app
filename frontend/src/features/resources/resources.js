const choices = (values) => values.split(" ").map((value) => ({ value, label: label(value) }));
export const label = (value) =>
	String(value)
		.replaceAll("_", " ")
		.replace(/^./, (letter) => letter.toUpperCase());
const status = (values) => ["status", values ? choices(values) : "text"];
const catalog = [status(), ["provider_id", "number"], ["category_id", "number"]];
const catalogFields = ["title", "status", "provider_profile.display_name", "category.name"];

export const resources = {
	providers: {
		title: "Providers",
		columns: ["display_name", "city", "approval_status", "created_at"],
		filters: [status("pending approved rejected all"), ["account_status", choices("active suspended")]],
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
		list: "Review provider profiles and manage their approval status.",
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
