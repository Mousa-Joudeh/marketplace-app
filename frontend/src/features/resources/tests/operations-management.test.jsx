import { describe, expect, it, vi } from "vitest";
import { downloadCsv } from "../../../lib/download-csv";
import { getRecordSections, recordFieldValue } from "../record-detail-fields";
import {
	averageReviewRating,
	formatRecordedAmount,
	managementResetParams,
	managementSortedPage,
	readRecordDataset,
	managementResources,
	managementTabState,
	moderateReviewBatch,
	readManagementFilters,
	readManagementSort,
	resources,
} from "../resources";

const read = (kind, query) => readManagementFilters(kind, new URLSearchParams(query));

describe("Admin operations management", () => {
	it("keeps booking reference limits and the report's exact UTC bounds", () => {
		const { status, filters } = read(
			"bookings",
			"status=pending&provider_id=3&date_from=2026-12-01&created_from=2026-11-30T21%3A00%3A00Z" +
				"&created_before=2026-12-09T04%3A05%3A06Z&pending_scope=upcoming&pending_as_of=2026-12-09T04%3A05%3A06Z" +
				"&search=" +
				"A".repeat(45),
		);
		expect(status).toBe("pending");
		expect(filters).toEqual({
			provider_id: "3",
			date_from: "2026-12-01",
			created_from: "2026-11-30T21:00:00Z",
			created_before: "2026-12-09T04:05:06Z",
			pending_scope: "upcoming",
			pending_as_of: "2026-12-09T04:05:06Z",
			search: "A".repeat(32),
		});
		expect(managementTabState("confirmed", status, filters)).toEqual({
			filters: { status: "confirmed" },
			showIndicator: false,
			noMatches: false,
		});
	});

	it("treats status and transaction type as independent and keeps inactive populations unfiltered", () => {
		const { status, filters } = read("payments", "status=failed&method=stripe&transaction_type=refund");
		expect(status).toBe("");
		expect(managementTabState("", status, filters, "transaction_type")).toMatchObject({
			filters: { transaction_type: "refund", method: "stripe", status: "failed" },
			showIndicator: true,
		});
		expect(managementTabState("charge", status, filters, "transaction_type")).toEqual({
			filters: { transaction_type: "charge" },
			showIndicator: false,
			noMatches: false,
		});
		expect(managementTabState("charge", "charge", filters, "transaction_type").noMatches).toBe(true);
		const next = managementResetParams("charge", 30, "tab");
		expect(next.toString()).toBe("tab=charge&size=30");
		expect(readManagementFilters("payments", next)).toEqual({ status: "charge", filters: {} });
		expect(managementResetParams("", 15, "tab").toString()).toBe("");
	});

	it("keeps review search out of the indicator and resets rating on tab changes", () => {
		const { filters } = read("reviews", "search=reference&rating=5&status_filter=hidden");
		expect(managementTabState("", "", filters).showIndicator).toBe(true);
		expect(managementTabState("", "", { search: "reference" }).showIndicator).toBe(false);
		expect(managementTabState("published", "", filters).filters).toEqual({ status: "published" });
		expect(read("reviews", "status=published&status_filter=published").filters).toEqual({});
		const next = managementResetParams("published", 15);
		expect(readManagementFilters("reviews", next)).toEqual({ status: "published", filters: {} });
	});

	it("weights all five rating counts and refuses incomplete or unreconciled populations", () => {
		expect(averageReviewRating(10, [1, 0, 1, 1, 7])).toBe(4.3);
		expect(averageReviewRating(11, [1, 0, 1, 1, 7])).toBeNull();
		expect(averageReviewRating(10, [1, 0, 1, undefined, 7])).toBeNull();
		expect(averageReviewRating(0, [0, 0, 0, 0, 0])).toBeNull();
	});

	it("uses newest first by default and allows supported sort columns", () => {
		for (const kind of ["bookings", "payments", "reviews"]) {
			expect(readManagementSort(kind, new URLSearchParams()).sorting).toEqual({
				id: "created_at",
				desc: true,
			});
			const id = managementResources[kind].columns[0];
			expect(readManagementSort(kind, new URLSearchParams({ sort: id, direction: "asc" })).sorting).toEqual({
				id,
				desc: false,
			});
			expect(readManagementSort(kind, new URLSearchParams("sort=id&direction=asc")).sorting).toEqual({
				id: "created_at",
				desc: true,
			});
			expect(getRecordSections(kind).main.length).toBeGreaterThan(0);
		}
		expect(managementResources.reviews.exportColumns).toEqual([
			"booking.reference",
			"rating",
			"status",
			"is_anonymous",
			"created_at",
		]);
		expect(managementResources.payments.exportColumns).toContain("currency");
		expect(formatRecordedAmount("14.125", "JOD")).toMatch(/JOD.*14[.,]125/);
		expect(recordFieldValue({ amount: "14.25", currency: "USD" }, "amount")).toMatch(/USD.*14[.,]25/);
		expect(formatRecordedAmount("14.125", null)).toBe("14.125");
	});
});

it("neutralizes formula prefixes in exported references", async () => {
	const blobs = [];
	const click = vi.fn();
	vi.stubGlobal("document", { createElement: () => ({ click }) });
	const capture = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
		blobs.push(blob);
		return "blob:test";
	});
	vi.useFakeTimers();
	try {
		downloadCsv("payments-displayed", ["Reference", "Amount", "Currency"], [["=2+2", "5.125", "JOD"]]);
		expect(click).toHaveBeenCalledOnce();
		expect(await blobs[0].text()).toContain('"\'=2+2","5.125","JOD"');
		vi.runAllTimers();
	} finally {
		capture.mockRestore();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	}
});

it("keeps per-review outcomes and retries only transient failures", async () => {
	const attempts = [1, 2, 3, 4].map((id) => ({ id, title: "Review " + id }));
	const write = vi
		.fn()
		.mockResolvedValueOnce({})
		.mockRejectedValueOnce({ status: 409, message: "Conflicting visibility" })
		.mockRejectedValueOnce({ status: 503, message: "Unavailable" })
		.mockRejectedValueOnce({ status: 403, message: "Forbidden" })
		.mockResolvedValueOnce({});
	const results = await moderateReviewBatch(attempts, [], write);
	expect(results).toMatchObject([
		{ id: 1, success: true },
		{ id: 2, success: false, retryable: false, message: "Conflicting visibility" },
		{ id: 3, success: false, retryable: true },
		{ id: 4, success: false, retryable: false },
	]);
	const retried = await moderateReviewBatch(
		results.filter(({ retryable }) => retryable),
		results,
		write,
	);
	expect(write.mock.calls.flat()).toEqual([1, 2, 3, 4, 3]);
	expect(retried.map(({ success }) => success)).toEqual([true, false, true, false]);
});

it("configures a singular Quick View title and identity field for every Admin resource", () => {
	const expected = {
		providers: ["Provider", "display_name"],
		users: ["User", "name"],
		categories: ["Category", "name"],
		spaces: ["Space", "title"],
		services: ["Service", "title"],
		packages: ["Package", "title"],
		bookings: ["Booking", "reference"],
		payments: ["Payment", "reference"],
		reviews: ["Review", "title"],
	};
	expect(
		Object.fromEntries(
			Object.entries(resources).map(([kind, config]) => [kind, [config.singularTitle, config.columns[0]]]),
		),
	).toEqual(expected);
	expect(Object.keys(resources).every((kind) => getRecordSections(kind))).toBe(true);
});

it("sorts recorded amounts, dates and ratings before slicing pages", async () => {
	const pages = [
		[{ id: 1, amount: "100.25", rating: 5, starts_at: "2026-12-01T08:00:00+03:00" }],
		[{ id: 2, amount: "9.75", rating: 2, starts_at: "2026-12-01T06:00:00Z" }],
		[{ id: 3, amount: null, rating: 4, starts_at: null }],
	];
	const rows = await readRecordDataset(async (page) => ({ data: pages[page - 1], last_page: 3 }));
	expect(managementSortedPage(rows, "amount", false, 1, 1).data[0].id).toBe(2);
	expect(managementSortedPage(rows, "amount", true, 3, 1).data[0].id).toBe(3);
	expect(managementSortedPage(rows, "rating", false, 2, 1).data[0].id).toBe(3);
	expect(managementSortedPage(rows, "starts_at", false, 1, 1).data[0].id).toBe(1);
});
