import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { favoriteScope, mutateCustomerFavorite } from "../../catalog/use-catalog-favorites.js";
import { favoriteParams, loadFavoritePage, readFavoriteFilters } from "../favorites-api.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));

const account = 42;
const identity = ["catalog-customer"];
const change = { customer: account, kind: "spaces", listing: "7" };
const ids = [...favoriteScope(account), "ids", "spaces"];
const origin = [...favoriteScope(account), "saved", "entry", "all", "oldest", ""];
const listing = { id: "7", type: "spaces", slug: "studio", title: "Studio", images: [] };
const item = { type: "spaces", listingId: "7", listing, notes: "Original" };
const actor = { id: account, status: "active", role: "customer" };

beforeEach(() => request.mockReset());

function seed() {
	const client = new QueryClient();
	client.setQueryData(identity, account);
	client.setQueryData(ids, new Set(["7"]));
	client.setQueryData(origin, { pages: [{ items: [item], total: 1 }], pageParams: [1] });
	return client;
}

it("validates URL filters and uses the actual favorites API pagination and sorting", async () => {
	const filters = readFavoriteFilters(new URLSearchParams("type=spaces&q=Room&sort=oldest&custom=1"));
	expect(favoriteParams(filters).toString()).toBe("type=spaces&sort=oldest&q=Room");
	const signal = new AbortController().signal;
	request
		.mockResolvedValueOnce({
			current_page: 2,
			last_page: 6,
			total: 82,
			data: [{ type: "spaces", listing_id: "7", available: false, notes: "Private", listing }],
		})
		.mockResolvedValueOnce(actor);
	expect(await loadFavoritePage(account, filters, 2, signal)).toEqual({
		total: 82,
		nextPage: 3,
		items: [{ type: "spaces", listingId: "7", listing: null, notes: null }],
	});
	expect(request).toHaveBeenNthCalledWith(
		1,
		"/api/customer/favorites?sort=oldest&page=2&per_page=15&type=spaces&search=Room",
		{ signal },
	);
});

it("omits sort_order, uses the confirmed note, and deletes notes with null", async () => {
	const client = seed();
	request.mockImplementation(async (path, options) =>
		path === "/api/user" ? actor : options?.method === "PUT" ? { data: { notes: options.body.notes } } : null,
	);
	try {
		await mutateCustomerFavorite(client, { ...change, notes: "<b>Private</b>", origin });
		expect(client.getQueryData(origin).pages[0].items[0].notes).toBe("<b>Private</b>");
		expect(request).toHaveBeenCalledWith("/api/customer/favorites/spaces/7", {
			method: "PUT",
			body: { notes: "<b>Private</b>" },
		});
		await mutateCustomerFavorite(client, { ...change, notes: null, origin });
		expect(client.getQueryData(origin).pages[0].items[0].notes).toBeNull();
	} finally {
		client.clear();
	}
});

it("serializes changes to a favorite and blocks a stale editor after removal", async () => {
	const client = seed();
	let finish;
	request.mockImplementation(async (path, options) => {
		if (path === "/api/user") return actor;
		if (options?.method === "DELETE")
			return new Promise((resolve) => {
				finish = resolve;
			});
		return null;
	});
	try {
		const removal = mutateCustomerFavorite(client, { ...change, remove: true });
		await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
		await expect(mutateCustomerFavorite(client, { ...change, notes: "Late", origin })).rejects.toThrow(
			"in progress",
		);
		finish(null);
		await removal;
		expect(client.getQueryData(ids)).toEqual(new Set());
		expect(client.getQueryData(origin).pages[0]).toEqual({ items: [], total: 0 });
		await expect(mutateCustomerFavorite(client, { ...change, notes: "Late", origin })).rejects.toThrow(
			"no longer available",
		);
		expect(request.mock.calls.filter(([, options]) => options?.method === "PUT")).toHaveLength(0);
	} finally {
		client.clear();
	}
});

it("keeps the existing note after a failed write and drops private cache on session mismatch", async () => {
	const client = seed();
	request.mockResolvedValueOnce(null).mockResolvedValueOnce(actor).mockRejectedValueOnce({ status: 503 });
	try {
		await expect(mutateCustomerFavorite(client, { ...change, notes: "Draft", origin })).rejects.toEqual({
			status: 503,
		});
		expect(client.getQueryData(origin).pages[0].items[0].notes).toBe("Original");
		request.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...actor, id: 61 });
		await expect(mutateCustomerFavorite(client, { ...change, remove: true })).rejects.toThrow(
			"Customer session changed",
		);
		expect(client.getQueryData(origin)).toBeUndefined();
		expect(client.getQueryData(ids)).toBeUndefined();
		expect(request.mock.calls.filter(([, options]) => options?.method === "DELETE")).toHaveLength(0);
	} finally {
		client.clear();
	}
});
