import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { providerBookings } from "../../provider/bookings/api/provider-bookings.api.js";
import { providerCatalog } from "../../provider/catalog/api/provider-catalog.api.js";
import { providerSearchOptions, summarizeProviderSearch } from "../hooks/use-provider-record-search.js";

vi.mock("../../provider/bookings/api/provider-bookings.api.js", () => ({ providerBookings: { list: vi.fn() } }));
vi.mock("../../provider/catalog/api/provider-catalog.api.js", () => ({ providerCatalog: { list: vi.fn() } }));

const sources = ["bookings", "spaces", "services", "equipment", "packages"].map((id) => ({
	id,
	path: id === "bookings" ? "/provider/bookings" : "/provider/catalog/" + id,
	label: id,
}));
const options = (term, accountId = 7, enabled = true) => providerSearchOptions(term, accountId, enabled, sources);

afterEach(() => {
	vi.useRealTimers();
	vi.resetAllMocks();
});

it("gates requests by account, opening, and source length limits", () => {
	expect(options(" x ")).toEqual([]);
	expect(options("valid", null)).toEqual([]);
	expect(options("valid", 7, false)).toEqual([]);
	expect(options("x".repeat(101))).toEqual([]);
	expect(options("x".repeat(33)).map(({ queryKey }) => queryKey.at(-2))).toEqual([
		"spaces",
		"services",
		"equipment",
		"packages",
	]);
	expect(options("  café  ")[0].queryKey).toEqual(["provider", "workspace", 7, "global-search", "bookings", "café"]);
});

it("debounces requests, caps results, and builds only owned detail links from numeric IDs", async () => {
	vi.useFakeTimers();
	providerBookings.list.mockResolvedValue({
		data: [{ id: "12", reference: "CAP-12", status: "pending" }],
		meta: { last_page: 2 },
	});
	providerCatalog.list.mockResolvedValue({
		data: [
			{ id: "../../admin", title: "Unsafe" },
			...Array.from({ length: 6 }, (_, index) => ({ id: String(index + 1), title: "Studio " + index })),
		],
	});
	const signal = new AbortController().signal;
	const booking = options(" CAP ")[0].queryFn({ signal });
	const spaces = options(" Studio ")[1].queryFn({ signal });
	await vi.advanceTimersByTimeAsync(299);
	expect(providerBookings.list).not.toHaveBeenCalled();
	expect(providerCatalog.list).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	expect(providerBookings.list).toHaveBeenCalledExactlyOnceWith({ search: "CAP", page: 1, per_page: 5 }, signal);
	expect(await booking).toMatchObject({ hasMore: true, items: [{ label: "CAP-12", to: "/provider/bookings/12" }] });
	expect(providerCatalog.list).toHaveBeenCalledExactlyOnceWith(
		"spaces",
		{ search: "Studio", page: 1, per_page: 5 },
		signal,
	);
	expect((await spaces).items.map(({ to }) => to)).toEqual(
		[1, 2, 3, 4].map((id) => "/provider/catalog/spaces/" + id),
	);
});

it("cancels stale debounce work and in-flight requests when the account or term changes", async () => {
	vi.useFakeTimers();
	let requestSignal;
	providerBookings.list.mockImplementation((_, signal) => {
		requestSignal = signal;
		return new Promise(() => {});
	});
	const client = new QueryClient();
	const observer = new QueryObserver(client, options("old")[0]);
	const unsubscribe = observer.subscribe(() => {});
	observer.setOptions(options("new")[0]);
	await vi.advanceTimersByTimeAsync(300);
	expect(providerBookings.list).toHaveBeenCalledTimes(1);
	expect(providerBookings.list.mock.calls[0][0].search).toBe("new");
	observer.setOptions(options("new", 8)[0]);
	expect(requestSignal.aborted).toBe(true);
	expect(observer.getCurrentResult().data).toBeUndefined();
	unsubscribe();
	await vi.advanceTimersByTimeAsync(300);
	expect(providerBookings.list).toHaveBeenCalledTimes(1);
	client.clear();
});

it("preserves partial results and retries only failed sources", () => {
	const group = { type: "bookings", items: [{ label: "CAP-12" }] };
	const good = { isSuccess: true, data: group, refetch: vi.fn() };
	const bad = { isError: true, error: { status: 500 }, refetch: vi.fn() };
	const result = summarizeProviderSearch([good, bad]);
	expect(result.groups).toEqual([group]);
	expect(result.error).toBeTruthy();
	result.retry();
	expect(bad.refetch).toHaveBeenCalledOnce();
	expect(good.refetch).not.toHaveBeenCalled();
	for (const status of [401, 403]) {
		expect(summarizeProviderSearch([good, { ...bad, error: { status } }])).toMatchObject({
			groups: [],
			denied: { status },
		});
	}
});
