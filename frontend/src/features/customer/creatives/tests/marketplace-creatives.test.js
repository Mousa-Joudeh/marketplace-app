import { expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { loadCreatives, loadCreativeWork } from "../marketplace-creatives.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));

it("rotates through a bounded window, excludes companies and deduplicates by slug", async () => {
	const one = { type: "creative", slug: "one", display_name: "One" };
	const two = { type: "creative", slug: "two", display_name: "Two" };
	request
		.mockReset()
		.mockResolvedValueOnce({ last_page: 3, data: [one] })
		.mockResolvedValueOnce({ data: [two, one, { type: "company", slug: "company", display_name: "Company" }] });
	expect((await loadCreatives(undefined, 1)).map((item) => item.slug)).toEqual(["two", "one"]);
	expect(request).toHaveBeenCalledTimes(2);
	expect(request.mock.calls[1][0]).toContain("type=creative&per_page=12&page=2");
});

it("uses one bounded portfolio request and rejects unscoped images", async () => {
	request
		.mockReset()
		.mockResolvedValueOnce({
			data: [
				{ media_type: "image", media_url: "/api/providers/another/portfolio/2/image" },
				{ media_type: "image", media_url: "/api/providers/one/portfolio/1/image" },
			],
		})
		.mockResolvedValueOnce({ data: [{ media_type: "image", media_url: "https://example.test/portrait.webp" }] });
	const { signal } = new AbortController();
	expect(await loadCreativeWork("one", signal)).toEqual({ url: "/api/providers/one/portfolio/1/image" });
	expect(request).toHaveBeenCalledExactlyOnceWith("/api/providers/one/portfolio?per_page=6", { signal });
	expect(await loadCreativeWork("one")).toBeNull();
});
