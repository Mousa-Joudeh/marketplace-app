import { beforeEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { changeSpaceFavorite, loadSpaces, publicSpace } from "../marketplace-spaces.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
beforeEach(() => request.mockReset());

it("uses bounded public listing requests and keeps the real API total", async () => {
	request.mockResolvedValue({
		data: [{ id: "2", title: "Studio", pricing: { hourly_rate: "12.00" } }],
		meta: { total: 9 },
	});
	const result = await loadSpaces("ar", new AbortController().signal);
	expect(request.mock.calls[0][0]).toBe("/api/marketplace/listings/spaces?per_page=12&lang=ar");
	expect(result.total).toBe(9);
	expect(result.spaces[0].hourly).toBe(12);
});

it("omits unsupported equipment, ratings and untrusted image URLs", () => {
	const space = publicSpace({
		id: 1,
		rating: 5,
		details: { equipment: ["Camera"], amenities: ["Wi-Fi"] },
		images: [{ url: "https://example.com/image.jpg" }],
	});
	expect(space.amenities).toEqual(["Wi-Fi"]);
	expect(space).not.toHaveProperty("rating");
	expect(space).not.toHaveProperty("equipment");
	expect(space.image).toBeUndefined();
	expect(space.hourly).toBeNull();
});

it("blocks a mutation when the verified account changes", async () => {
	request.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 19, role: "customer", status: "active" });
	await expect(changeSpaceFavorite("10", false, 17)).rejects.toThrow("Customer session changed");
	expect(request.mock.calls.map(([url]) => url)).toEqual(["/sanctum/csrf-cookie", "/api/user"]);
});

it("uses authenticated PUT and DELETE for the verified owner in mocked tests", async () => {
	for (const [saved, method] of [
		[false, "PUT"],
		[true, "DELETE"],
	]) {
		request
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ id: 17, role: "customer", status: "active" })
			.mockResolvedValueOnce(null);
		await changeSpaceFavorite("10", saved, 17);
		expect(request).toHaveBeenLastCalledWith(
			"/api/customer/favorites/spaces/10",
			expect.objectContaining({ method }),
		);
	}
});
