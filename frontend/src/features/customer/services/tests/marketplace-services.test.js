import { expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { loadService, loadServices, publicService } from "../marketplace-services.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
const service = {
	id: 3,
	slug: "studio",
	title: "Studio production",
	pricing: { price: "25.00", currency: "JOD", unit: "hourly", add_on_only: true },
	details: { estimated_duration_minutes: 90, location_mode: "studio", deliverables: "Final files" },
	images: [{ url: "https://example.com/image.jpg" }, { url: "/api/marketplace/listings/services/studio/images/1" }],
};

it("uses the public service contract and localized list and detail requests", async () => {
	const signal = new AbortController().signal;
	request.mockResolvedValueOnce({ data: [service], meta: { total: 1 } }).mockResolvedValueOnce({ data: service });
	expect(await loadServices("ar", signal)).toEqual({ items: [publicService(service)], total: 1 });
	expect(request).toHaveBeenCalledWith("/api/marketplace/listings/services?per_page=12&lang=ar", { signal });
	expect(await loadService("studio", "en", signal)).toMatchObject({
		price: 25,
		unit: "hourly",
		addOnOnly: true,
		duration: 90,
		deliverables: "Final files",
		image: { url: service.images[1].url },
	});
	expect(request).toHaveBeenCalledWith("/api/marketplace/listings/services/studio?lang=en", { signal });
});

it("keeps absent prices absent and rejects malformed list responses", async () => {
	expect(publicService({ id: 1, pricing: { price: null } }).price).toBeNull();
	request.mockResolvedValueOnce({ data: [], meta: { total: "unknown" } });
	await expect(loadServices("en")).rejects.toThrow("Unexpected Services response");
});
