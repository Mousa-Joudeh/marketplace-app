import { columnLabel, formatRecordedAmount, formatValue, valueAt } from "./resources";

export const recordSections = {
	users: {
		main: [["Contact information", "email", "city"]],
		side: [["Account access", "role", "email_verified_at", "created_at", "id"]],
	},
	providers: {
		main: [
			["Business profile", "tagline", "bio", "instagram_url"],
			["Location", "city", "district", "public_address"],
		],
		side: [["Profile information", "slug", "created_at", "id"]],
	},
	categories: {
		main: [
			["Category overview", "description", "slug"],
			["Hierarchy and ordering", "parent.name", "parent_id", "sort_order"],
		],
		side: [["Visibility and metadata", "is_active", "icon_key", "created_at", "updated_at", "id"]],
	},
	spaces: {
		main: [
			["Overview", "description", "capacity", "area_sqm", "amenities", "house_rules"],
			["Location", "address", "city", "district"],
		],
		side: [
			["Pricing", "hourly_rate", "daily_rate"],
			["Booking requirements", "min_booking_minutes", "max_booking_minutes", "booking_buffer_minutes"],
		],
	},
	services: {
		main: [
			["Overview and delivery", "description", "service_kind", "location_mode", "is_addon_only"],
			["Scope and deliverables", "deliverables", "scope_limits", "client_requirements"],
		],
		side: [
			["Pricing", "price", "pricing_unit"],
			[
				"Booking and delivery terms",
				"estimated_duration_minutes",
				"min_booking_minutes",
				"max_booking_minutes",
				"booking_lead_time_hours",
				"delivery_turnaround_days",
				"revision_limit",
			],
		],
	},
	packages: {
		main: [
			["Overview", "description"],
			["Scope and deliverables", "deliverables", "scope_limits", "client_requirements"],
		],
		side: [
			["Pricing", "price"],
			[
				"Booking terms",
				"session_duration_minutes",
				"max_participants",
				"bookable_from",
				"bookable_until",
				"booking_lead_time_hours",
				"delivery_turnaround_days",
				"revision_limit",
			],
		],
	},
};

const operationsSections = {
	bookings: {
		main: [
			["Schedule", "starts_at", "ends_at", "address", "participant_count", "delivery_due_at", "payment_due_at"],
			["Agreed scope", "agreed_scope"],
		],
		side: [
			["Booked amounts", "subtotal_amount", "discount_amount", "total_amount", "currency"],
			[
				"Booking lifecycle",
				"created_at",
				"confirmed_at",
				"completed_at",
				"cancelled_at",
				"rejected_at",
				"updated_at",
			],
		],
	},
	payments: {
		main: [["Transaction details", "transaction_type", "method", "amount", "currency"]],
		side: [["Transaction dates", "created_at", "paid_at", "processed_at", "updated_at"]],
	},
	reviews: {
		main: [
			["Review content", "comment", "is_anonymous"],
			["Provider reply", "provider_reply", "provider_replied_at"],
		],
		side: [
			["Ratings", "rating", "quality_rating", "communication_rating", "value_rating"],
			["Moderation", "moderation_reason", "moderated_at", "moderated_by_user_id", "created_at"],
		],
	},
};

export function getRecordSections(kind) {
	return recordSections[kind] ?? operationsSections[kind];
}

export const catalogKinds = ["spaces", "services", "packages"];
const recordedAmounts = new Set([
	"amount",
	"total_amount",
	"subtotal_amount",
	"discount_amount",
	"unit_price",
	"line_total_amount",
]);
const catalogPrices = new Set(["price", "hourly_rate", "daily_rate"]);
const amount = new Intl.NumberFormat(undefined, { style: "currency", currency: "JOD" });

export function recordFieldLabel(field) {
	return (
		{
			id: "Record ID",
			total_amount: "Booked total",
			is_anonymous: "Anonymous review",
			rating: "Overall rating",
			pricing_unit_snapshot: "Pricing unit",
			"parent.name": "Parent category",
			parent_id: "Parent category ID",
			email_verified_at: "Email verification",
			created_at: "Created",
			updated_at: "Last updated",
			area_sqm: "Area (m²)",
			is_addon_only: "Add-on only",
			is_active: "Visibility",
			pricing_unit: "Price unit",
		}[field] ?? columnLabel(field)
	);
}

export function recordFieldValue(row, field) {
	const value = valueAt(row, field);
	if (field === "email_verified_at") return value ? "Verified · " + formatValue(value, field) : "Unverified";
	if (field === "parent_id" && value == null) return "Top-level category";
	if (value == null || value === "") return catalogPrices.has(field) ? "Rate not set" : "Not provided";
	if (recordedAmounts.has(field)) return formatRecordedAmount(value, row.currency);
	if (catalogPrices.has(field) && Number.isFinite(Number(value))) return amount.format(Number(value));
	if (Array.isArray(value)) {
		const items = value.filter((item) => ["string", "number"].includes(typeof item));
		return items.length ? items.join("\n") : "None listed";
	}
	if (typeof value === "object") return "Not provided";
	if (field === "is_active") return value ? "Active" : "Inactive";
	if (
		[
			"role",
			"service_kind",
			"location_mode",
			"pricing_unit",
			"provider_type",
			"pricing_unit_snapshot",
			"transaction_type",
			"item_role",
			"method",
			"status",
		].includes(field)
	)
		return columnLabel(value);
	if (field === "bookable_from" || field === "bookable_until") return formatValue(value, "created_at");
	return formatValue(value, field);
}

export function recordStatus(kind, row) {
	if (kind === "categories" && row.is_active != null) return row.is_active ? "active" : "inactive";
	return kind === "providers" ? row.approval_status : row.status;
}
