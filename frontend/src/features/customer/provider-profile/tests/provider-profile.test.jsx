import { expect, it, vi } from "vitest";
import { publicWork, loadReviews, loadWork } from "../provider-profile-api.js";
import { request } from "../../../../services/api/client.js";
vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
it("keeps only supplied public listing paths and handles absent media", () => {
	expect(
		publicWork("studio", {
			id: "2",
			listing_links: [
				{ type: "spaces", slug: "daylight" },
				{ type: "services", slug: "../private" },
			],
		}),
	).toMatchObject({ media_url: null, links: [{ type: "spaces", path: "/spaces/daylight" }] });
	expect(
		publicWork("studio", { id: "1", media_type: "image", media_url: "/api/providers/other/portfolio/1/image" })
			.media_url,
	).toBeNull();
});
it("allows canonical video destinations only", () => {
	const video = (url) => publicWork("studio", { media_type: "video", media_url: url }).media_url;
	expect(video("https://vimeo.com/123")).toBeTruthy();
	expect(video("https://vimeo.com.example.org/123")).toBeNull();
});
it("uses portfolio meta and provider-only review filters", async () => {
	request.mockResolvedValueOnce({ data: [], meta: { page: 1, last_page: 2 } });
	expect((await loadWork("studio", "image", 1)).next).toBe(2);
	expect(request).toHaveBeenCalledWith(
		"/api/providers/studio/portfolio?page=1&per_page=12&media_type=image",
		expect.anything(),
	);
	request.mockResolvedValueOnce({ data: [], summary: { distribution: Array(5) } });
	await loadReviews("studio", 4, 2);
	expect(request).toHaveBeenCalledWith(
		"/api/marketplace/providers/studio/reviews?page=2&per_page=5&rating=4",
		expect.anything(),
	);
});
