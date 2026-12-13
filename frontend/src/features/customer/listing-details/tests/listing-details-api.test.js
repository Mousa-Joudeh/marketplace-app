import { it, expect, vi } from "vitest";
import { request, postWithCsrf } from "../../../../services/api/client.js";
import { getAvailability, getQuote, getReviews } from "../listing-details-api.js";
vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn(), postWithCsrf: vi.fn() }));
const item = { type: "spaces", slug: "loft" };
const form = { date: "2027-01-01", duration: 90, unit: "hourly", participants: "2", extras: { "spaces:8": "3" } };
it.each(["hourly", "daily", "fixed"])("sends supported fields for %s availability", async (unit) => {
	request.mockResolvedValueOnce({ data: { slots: [] } });
	await getAvailability(item, { ...form, unit });
	const url = new URL(request.mock.lastCall[0], "https://example.test");
	expect(url.pathname).toBe("/api/marketplace/listings/spaces/loft/availability");
	expect(url.searchParams.get("duration_minutes")).toBe(unit === "hourly" ? "90" : null);
	expect(url.searchParams.get("add_ons[0][id]")).toBe("spaces:8");
	expect(url.searchParams.get("add_ons[0][quantity]")).toBe("3");
	expect(url.searchParams.get("until")).toBe(form.date);
});
it("quotes only the selected slot and choices", async () => {
	const slot = { starts_at: "2027-01-01T09:00:00+00:00", ends_at: "2027-01-01T10:30:00+00:00" };
	postWithCsrf.mockResolvedValueOnce({ data: { pricing: { total: "10.000" } } });
	await getQuote(item, form, { ...slot, total: 0 });
	expect(postWithCsrf).toHaveBeenCalledWith(
		"/api/customer/quotes/spaces/loft",
		{ ...slot, participant_count: 2, unit: "hourly", add_ons: [{ id: "spaces:8", quantity: 3 }] },
		true,
	);
});
it("preserves availability conflicts", async () => {
	request.mockRejectedValueOnce({ status: 409 });
	await expect(getAvailability(item, form)).rejects.toMatchObject({ status: 409 });
});
it("scopes ratings and pagination to one listing", async () => {
	request.mockResolvedValueOnce({ data: [], summary: { distribution: [] } });
	await getReviews(item, 4, 2);
	expect(request.mock.lastCall[0]).toBe("/api/marketplace/listings/spaces/loft/reviews?page=2&per_page=5&rating=4");
});
it("rejects invalid listing paths", async () => {
	await expect(getReviews({ ...item, slug: "../other" }, 0, 1)).rejects.toThrow("Invalid listing");
});
