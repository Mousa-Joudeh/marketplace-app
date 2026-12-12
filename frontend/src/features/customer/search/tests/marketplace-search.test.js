import { expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { searchMarketplace, searchTerm } from "../marketplace-search.js";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));

it("keeps listing and creative results when companies fail, with bounded API requests", async () => {
	request.mockImplementation(async (path) => {
		expect(path).toContain("per_page=5");
		if (path.includes("type=company")) throw Error("unavailable");
		if (path.includes("/providers")) return { data: [{ slug: "person", display_name: "Creative" }] };
		return {
			data: {
				spaces: { data: [{ slug: "studio", title: "Studio" }] },
				services: { data: [] },
				packages: { data: [] },
			},
		};
	});
	const result = await searchMarketplace("studio", "all", "ar", new AbortController().signal);
	expect(result.failed).toEqual(["companies"]);
	expect(result.groups.spaces[0].title).toBe("Studio");
	expect(result.groups.creatives[0].title).toBe("Creative");
	expect(searchTerm("ك".repeat(101))).toHaveLength(100);
});

it("rejects stale aborted requests", async () => {
	const controller = new AbortController();
	controller.abort();
	await expect(searchMarketplace("film", "spaces", "en", controller.signal)).rejects.toHaveProperty(
		"name",
		"AbortError",
	);
});
