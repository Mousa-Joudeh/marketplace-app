import { expect, it } from "vitest";
import {
	bookingDrillDown,
	bookingFileError,
	bookingFilters,
	mergeMessages,
	queueBookingRoute,
	safeDeliveryUrl,
	validBookingRange,
} from "../utils/provider-booking-model.js";

it("uses only filters matching the booking KPI and chart populations", () => {
	const period = { from: "2026-12-01", until: "2026-12-31" };
	expect(bookingDrillDown("bookings_created", period)).toBe("/provider/bookings?from=2026-12-01&until=2026-12-31");
	expect(bookingDrillDown("pending_bookings", period)).toBe("/provider/bookings?status=pending");
	expect(bookingDrillDown("booking_status", period, "confirmed")).toContain("&status=confirmed");
	expect(bookingDrillDown("upcoming_bookings", period)).toBeNull();
	expect(bookingDrillDown("booking_value", period)).toBeNull();
	expect(queueBookingRoute("delivery_overdue", "12")).toBe("/provider/bookings/12/deliveries");
	expect(queueBookingRoute("unread_thread", "12")).toBe("/provider/bookings/12/messages");
	expect(queueBookingRoute("unanswered_review", "12")).toBeNull();
	expect(queueBookingRoute("pending_booking", "../12")).toBeNull();
});
it("bounds dates, status, search and pagination", () => {
	expect(validBookingRange("2024-01-01", "2024-12-31")).toBe(true);
	expect(validBookingRange("2024-01-01", "2025-01-01")).toBe(false);
	expect(validBookingRange("2026-02-30", "2026-03-07")).toBe(false);
	const params = new URLSearchParams({
		search: "x".repeat(40),
		page: "10001",
		per_page: "51",
		status: "draft",
		from: "2026-01-01",
	});
	expect(bookingFilters(params)).toEqual({
		search: "x".repeat(32),
		status: "",
		sort: "-created_at",
		page: 10000,
		per_page: 25,
	});
});
it("deduplicates overlapping pages and orders same-time IDs numerically", () => {
	const message = (id, read_at = null) => ({ id, created_at: "2026-12-06T14:00:00.000Z", read_at });
	expect(mergeMessages([{ data: [message("10"), message("2")] }, { data: [message(2, "read")] }])).toEqual([
		message(2, "read"),
		message("10"),
	]);
});
it("requires safe HTTPS and supports 10 MiB PDF, PNG and JPEG uploads", () => {
	expect(safeDeliveryUrl("https://example.test/file")).toBe("https://example.test/file");
	expect(safeDeliveryUrl("https://user:password@example.test/file")).toBeNull();
	expect(safeDeliveryUrl("http://example.test/file")).toBeNull();
	expect(bookingFileError({ type: "application/pdf", size: 10 * 1024 * 1024 })).toBe("");
	expect(bookingFileError({ type: "image/jpeg", size: 10 * 1024 * 1024 + 1 })).toContain("10 MiB");
	expect(bookingFileError({ type: "image/svg+xml", size: 20 })).toContain("PDF");
});
