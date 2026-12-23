import { expect, it, vi } from "vitest";
import { postWithCsrf } from "../../services/api/client.js";
import { createBooking } from "../../features/customer/listing-details/listing-details-api.js";
import { usd } from "./stripe-payment.jsx";
vi.mock("../../services/api/client.js", () => ({ postWithCsrf: vi.fn() }));
it("sends the selection and retry key without accepting a browser price", async () => {
	const key = crypto.randomUUID();
	postWithCsrf.mockResolvedValue({ data: { id: "17" } });
	const slot = { starts_at: "2027-02-01T10:00:00Z", ends_at: "2027-02-01T11:00:00Z" };
	expect(
		await createBooking(
			{ type: "spaces", slug: "studio" },
			{ unit: "hourly", participants: "2", extras: { 3: "1" }, total: 1 },
			slot,
			key,
		),
	).toBe("17");
	expect(postWithCsrf).toHaveBeenCalledWith(
		"/api/customer/bookings/spaces/studio",
		{ unit: "hourly", participant_count: 2, add_ons: [{ id: "3", quantity: 1 }], ...slot, client_request_id: key },
		true,
	);
});
it("displays only the server USD charge in cents", () => {
	expect(usd({ currency: "USD", amount_minor: 14104 })).toBe("141.04 USD");
	for (const data of [
		{ currency: "JOD", amount_minor: 100 },
		{ currency: "USD", amount_minor: 1.1 },
	])
		expect(() => usd(data)).toThrow();
});
