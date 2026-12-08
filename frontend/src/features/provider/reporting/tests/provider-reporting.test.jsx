import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { providerOverview } from "../../overview/api/provider-overview.api.js";
import { kpiPresentation, providerChart } from "../../overview/utils/provider-overview-model.js";
import { providerReporting } from "../api/provider-reporting.api.js";
import {
	reportDrillDown,
	reportPeriod,
	reviewFilters,
	reviewReplyEligible,
} from "../utils/provider-reporting-model.js";

vi.mock("../../../../services/api/client.js", async (original) => ({ ...(await original()), request: vi.fn() }));
const period = { date_from: "2025-01-01", date_to: "2026-01-01" };

it("re-enables an uncertain reply only for the matching review with both reply fields empty", () => {
	const review = { id: "25", provider_reply: null, provider_replied_at: null };
	expect(reviewReplyEligible(undefined, "25")).toBe(false);
	expect(reviewReplyEligible({ data: [review] }, "26")).toBe(false);
	expect(reviewReplyEligible({ data: [{ ...review, provider_reply: "Thank you" }] }, "25")).toBe(false);
	expect(reviewReplyEligible({ data: [{ ...review, provider_replied_at: "2026-01-01" }] }, "25")).toBe(false);
	expect(reviewReplyEligible({ data: [review] }, "25")).toBe(true);
});

afterEach(() => {
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

it("accepts 366 inclusive dates and rejects malformed, incomplete or oversized ranges", () => {
	const read = (query, optional = false) => reportPeriod(new URLSearchParams(query), optional, "2026-02-01");
	expect(read("from=2025-01-01&until=2026-01-01")).toEqual({ period, preset: "custom", invalid: false });
	expect(read("from=2025-01-01&until=2026-01-02").invalid).toBe(true);
	expect(read("from=2026-02-30&until=2026-02-30", true)).toMatchObject({ invalid: true, period: null });
	expect(read("until=2026-02-01", true)).toMatchObject({ invalid: true, period: null });
});

it("uses separate analytics requests and omits compare when disabled", () => {
	const selection = { kpi_ids: ["booking_value"], chart_ids: ["rating_distribution"] };
	providerOverview.analytics(period, selection, false);
	providerOverview.analytics(period, selection, true);
	const [first, last] = request.mock.calls.map(([url]) => new URL(url, "https://example.test"));
	expect(first.pathname).toBe("/api/provider/analytics");
	expect(first.searchParams.get("compare")).toBeNull();
	expect(last.searchParams.get("compare")).toBe("previous");
	expect(last.searchParams.getAll("kpi_ids[]")).toEqual(["booking_value"]);
	expect(last.searchParams.getAll("chart_ids[]")).toEqual(["rating_distribution"]);
});

it("keeps non-comparable snapshots and null averages, and uses returned weekly ranges", () => {
	const comparison = { previous_value: 3, percent_change: 5 };
	const snapshot = kpiPresentation(
		{ id: "pending_bookings", unit: "count", supports_comparison: false },
		{ value: 5, comparison },
	);
	expect(snapshot.definition.scope).toBe("snapshot");
	expect(snapshot.reading.comparison).toBeNull();
	expect(
		kpiPresentation(
			{ id: "average_rating", unit: "rating", supports_comparison: true },
			{ value: null, comparison },
		).reading.value,
	).toBeNull();
	const point = { from: "2025-04-07", until: "2025-04-13", value: "3.200" };
	const chart = providerChart({ id: "booking_value_trend", unit: "JOD" }, { data: { points: [point] } });
	expect(chart.model.rows[0].points.current.range).toBe("2025-04-07 – 2025-04-13");
	expect(reportDrillDown("booking_value_trend", point)).toBe("/provider/finance?from=2025-04-07&until=2025-04-13");
	expect(reportDrillDown("rating_distribution", { from: "2025-01-01", until: "2025-01-31" }, 2)).toBe(
		"/provider/reviews?from=2025-01-01&until=2025-01-31&rating=2",
	);
	expect(reportDrillDown("upcoming_bookings")).toBeNull();
});

it("uses identical Finance dates for the summary and CSV and exposes export failures", async () => {
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(
			new Response("booking_value\n", { headers: { "Content-Type": "text/csv; charset=UTF-8" } }),
		)
		.mockResolvedValueOnce(new Response(null, { status: 422 }))
		.mockResolvedValueOnce(new Response(null, { status: 401 }))
		.mockResolvedValueOnce(new Response("unexpected", { headers: { "Content-Type": "text/html" } }));
	vi.stubGlobal("fetch", fetch);
	providerReporting.finance(period);
	expect(request.mock.calls[0][0]).toBe("/api/provider/finance/summary?from=2025-01-01&until=2026-01-01");
	expect(await (await providerOverview.financeExport(period)).text()).toBe("booking_value\n");
	expect(fetch.mock.calls[0]).toMatchObject([
		"/api/provider/finance/export?from=2025-01-01&until=2026-01-01&format=csv",
		{ credentials: "same-origin", redirect: "error" },
	]);
	await expect(providerOverview.financeExport(period)).rejects.toMatchObject({ status: 422 });
	await expect(providerOverview.financeExport(period)).rejects.toMatchObject({ status: 401 });
	await expect(providerOverview.financeExport(period)).rejects.toThrow("CSV");
});

it("uses matching filters for ratings and a bounded page for the review list", () => {
	const query = new URLSearchParams("rating=4&sort=-rating&page=90001&search=unsupported");
	const filters = reviewFilters(query, period);
	providerReporting.reviews(filters);
	providerReporting.reviewSummary(filters);
	expect(request.mock.calls.map(([url]) => url)).toEqual([
		"/api/provider/reviews?from=2025-01-01&until=2026-01-01&rating=4&sort=-rating&page=10000",
		"/api/provider/reviews/summary?from=2025-01-01&until=2026-01-01&rating=4",
	]);
});

it.each([404, 409])("propagates reply %i with a single owned review write", async (status) => {
	request.mockRejectedValueOnce({ status });
	await expect(providerReporting.reply("25", "Thank you")).rejects.toMatchObject({ status });
	expect(request).toHaveBeenCalledExactlyOnceWith("/api/provider/reviews/25/reply", {
		method: "POST",
		body: { reply: "Thank you" },
		signal: undefined,
	});
	expect(() => providerReporting.reply("../25", "Thank you")).toThrow("Invalid review identifier");
});
