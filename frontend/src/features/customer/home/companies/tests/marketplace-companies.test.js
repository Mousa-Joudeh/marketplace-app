import { expect, it, vi } from "vitest";
import { request } from "../../../../../services/api/client.js";
import { loadCompanies } from "../marketplace-companies.js";
import { CYCLE_MS, TRANSITION_MS } from "../use-company-playback.js";

vi.mock("../../../../../services/api/client.js", () => ({ request: vi.fn() }));

it("deduplicates companies and uses only scoped portfolio images and limits the collage", async () => {
	const row = { type: "company", slug: "studio", display_name: "Studio" };
	request
		.mockReset()
		.mockResolvedValueOnce({ data: [row, row, { ...row, type: "creative", slug: "person" }] })
		.mockResolvedValueOnce({ data: { slug: "studio", categories: [{ name: "Film" }] } })
		.mockResolvedValueOnce({
			data: [
				{ media_type: "image", media_url: "/api/providers/other/portfolio/1/image" },
				{ media_type: "image", media_url: "/api/providers/studio/portfolio/2/image" },
				{ media_type: "image", media_url: "/api/providers/studio/portfolio/3/image" },
				{ media_type: "image", media_url: "/api/providers/studio/portfolio/4/image" },
				{ media_type: "image", media_url: "/api/providers/studio/portfolio/5/image" },
				{ media_type: "image", media_url: "/api/providers/studio/portfolio/6/image" },
			],
		});
	expect(await loadCompanies()).toMatchObject([
		{
			slug: "studio",
			categories: ["Film"],
			backgrounds: [2, 3, 4, 5].map((id) => "/api/providers/studio/portfolio/" + id + "/image"),
		},
	]);
	expect(request).toHaveBeenCalledTimes(3);
});

it("skips unrelated listings and uses the first owned image in category order", async () => {
	const url = "/api/marketplace/listings/packages/package/images/12";
	request
		.mockReset()
		.mockResolvedValueOnce({ data: [{ type: "company", slug: "studio", display_name: "Studio" }] })
		.mockRejectedValueOnce(new Error("Profile unavailable"))
		.mockResolvedValueOnce({ data: [] })
		.mockResolvedValueOnce({
			data: {
				services: {
					data: [
						{
							slug: "service",
							provider: { slug: "other" },
							images: [{ url: "/api/marketplace/listings/services/service/images/13" }],
						},
					],
				},
				packages: { data: [{ slug: "package", provider: { slug: "studio" }, images: [{ url }] }] },
			},
		});
	expect(await loadCompanies()).toMatchObject([{ categories: [], backgrounds: [url] }]);
	expect(request.mock.calls.at(-1)[0]).toBe("/api/marketplace/listings?per_page=4&provider=studio");
	expect(CYCLE_MS).toBe(1750);
	expect(TRANSITION_MS).toBe(500);
});
