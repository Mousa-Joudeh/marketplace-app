import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { dashboardPath, providerOverview } from "../api/provider-overview.api.js";

vi.mock("../../../../services/api/client.js", () => ({
	request: vi.fn(),
	ApiError: class extends Error {
		constructor(status, message) {
			super(message);
			this.status = status;
		}
	},
}));

const period = { date_from: "2026-11-01", date_to: "2026-11-30" };
afterEach(() => {
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

it("encodes ordered selections as Laravel lists and omits empty lists", () => {
	const path = dashboardPath(period, { kpi_ids: [], chart_ids: ["rating_distribution", "booking_status"] });
	const params = new URL(path, "https://example.test").searchParams;
	expect(params.getAll("chart_ids[]")).toEqual(["rating_distribution", "booking_status"]);
	expect(params.has("kpi_ids[]")).toBe(false);
	expect(Object.fromEntries(params)).toMatchObject({ from: "2026-11-01", until: "2026-11-30", compare: "previous" });
});

it("uses the opaque cursor and sends category-specific alert and activity filters", () => {
	const signal = new AbortController().signal;
	providerOverview.alerts("unread_thread", signal);
	providerOverview.activity({ type: "provider.review.replied", period, cursor: "a+/" }, signal);
	expect(request).toHaveBeenNthCalledWith(1, "/api/provider/alerts?type=unread_thread", { signal });
	const [path, options] = request.mock.calls[1];
	expect(Object.fromEntries(new URL(path, "https://example.test").searchParams)).toEqual({
		per_page: "10",
		cursor: "a+/",
		type: "provider.review.replied",
		from: "2026-11-01",
		until: "2026-11-30",
	});
	expect(options.signal).toBe(signal);
});

it("accepts only CSV and propagates denied export statuses", async () => {
	const csv = new Response("reference,value\n", { headers: { "content-type": "text/csv; charset=UTF-8" } });
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(csv)
		.mockResolvedValueOnce(new Response("wrong MIME"))
		.mockResolvedValueOnce(new Response(null, { status: 403 }));
	vi.stubGlobal("fetch", fetch);
	const data = await providerOverview.exportReport("booking_value", period);
	expect(await data.text()).toBe("reference,value\n");
	expect(fetch).toHaveBeenCalledWith(
		"/api/provider/analytics/export?from=2026-11-01&until=2026-11-30&report=booking_value&format=csv",
		expect.objectContaining({ credentials: "same-origin", redirect: "error" }),
	);
	await expect(providerOverview.exportReport("bookings", period)).rejects.toThrow("did not return a CSV");
	await expect(providerOverview.exportReport("bookings", period)).rejects.toMatchObject({ status: 403 });
	await expect(providerOverview.exportReport("revenue", period)).rejects.toThrow("supported export");
	expect(fetch).toHaveBeenCalledTimes(3);
});
