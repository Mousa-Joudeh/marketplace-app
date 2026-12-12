import { expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { loadPackage, loadPackages, publicPackage } from "../marketplace-packages.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));

const listing = {
	id: 2,
	slug: "launch",
	title: "Launch package",
	pricing: { currency: "JOD", unit: "fixed", price: "215.00" },
	details: {
		session_duration_minutes: 90,
		max_participants: 8,
		deliverables: "Edited photographs",
		scope_limits: "One setup",
		client_requirements: "Bring the product",
	},
	images: [{ url: "https://example.com/photo.webp" }, { url: "/api/marketplace/listings/packages/launch/images/4" }],
};

it("maps verified package fields and requests localized public list and detail endpoints", async () => {
	const signal = new AbortController().signal;
	request.mockResolvedValueOnce({ data: [listing], meta: { total: 1 } }).mockResolvedValueOnce({ data: listing });
	expect(await loadPackages("ar", signal)).toEqual({ items: [publicPackage(listing)], total: 1 });
	expect(request).toHaveBeenCalledWith("/api/marketplace/listings/packages?per_page=12&lang=ar", { signal });
	expect(await loadPackage("launch", "en", signal)).toMatchObject({
		price: 215,
		duration: 90,
		participants: 8,
		deliverables: "Edited photographs",
		scopeLimits: "One setup",
		requirements: "Bring the product",
		image: listing.images[1],
	});
	expect(request).toHaveBeenCalledWith("/api/marketplace/listings/packages/launch?lang=en", { signal });
});

it("keeps missing prices absent and rejects malformed responses", async () => {
	expect(publicPackage({ id: 1, pricing: { currency: "JOD", unit: "fixed", price: "" } }).price).toBeNull();
	request.mockResolvedValueOnce({ data: [], meta: { total: "unknown" } }).mockResolvedValueOnce({ data: null });
	await expect(loadPackages("en")).rejects.toThrow("Unexpected Packages response");
	await expect(loadPackage("launch", "en")).rejects.toThrow("Unexpected Package response");
});
