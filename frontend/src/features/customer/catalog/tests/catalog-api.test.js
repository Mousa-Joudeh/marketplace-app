import { beforeEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import {
	catalogListing,
	changeCatalogFavorite,
	loadCatalog,
	loadCatalogCustomer,
	loadCatalogFavorites,
} from "../catalog-api.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
beforeEach(() => request.mockReset());

const fixture = {
	id: "5",
	type: "packages",
	slug: "production",
	title: "Production",
	images: [
		{ url: "/api/marketplace/listings/packages/production/images/8" },
		{ url: "/api/marketplace/listings/packages/production/images/9" },
		{ url: "/api/marketplace/listings/packages/private/images/9" },
		{ url: "https://outside.example/p.jpg" },
	],
};

it("keeps authoritative totals and only accepts media URLs for the current public listing", async () => {
	request.mockResolvedValue({ data: [fixture], meta: { total: 83, current_page: 2, last_page: 6 } });
	const signal = new AbortController().signal;
	const result = await loadCatalog("packages", "page=2&image_limit=5", signal);
	expect(request).toHaveBeenCalledWith("/api/marketplace/listings/packages?page=2&image_limit=5", { signal });
	expect(result.meta.total).toBe(83);
	expect(result.listings[0].images).toEqual(fixture.images.slice(0, 2));
	expect(() => catalogListing("spaces", fixture)).toThrow();
});

it("reuses guest detection and scopes favorite mutations to the verified customer and listing type", async () => {
	request.mockRejectedValueOnce({ status: 401 });
	expect(await loadCatalogCustomer()).toBe("guest");
	request
		.mockResolvedValueOnce(null)
		.mockResolvedValueOnce({ role: "customer", status: "active", id: 42 })
		.mockResolvedValueOnce(null);
	await changeCatalogFavorite("services", "25", false, 42);
	expect(request).toHaveBeenLastCalledWith("/api/customer/favorites/services/25", { method: "PUT" });
	request.mockResolvedValueOnce(null).mockResolvedValueOnce({ role: "customer", status: "active", id: 41 });
	await expect(changeCatalogFavorite("services", "25", true, 42)).rejects.toThrow("Customer session changed");
	expect(request).not.toHaveBeenCalledWith("/api/customer/favorites/services/25", { method: "DELETE" });
});

it("reads each available page and rejects results when the viewer changes", async () => {
	request
		.mockResolvedValueOnce({ data: [{ type: "packages", listing_id: "5" }], next_page_url: "/next" })
		.mockResolvedValueOnce({ data: [{ type: "packages", listing_id: "12" }] })
		.mockResolvedValueOnce({ role: "customer", status: "active", id: 42 });
	expect(await loadCatalogFavorites("packages", 42)).toEqual(new Set(["5", "12"]));
	expect(request.mock.calls[1][0]).toContain("page=2");
	request.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ role: "customer", status: "active", id: 41 });
	await expect(loadCatalogFavorites("packages", 42)).rejects.toThrow("Customer session changed");
});
