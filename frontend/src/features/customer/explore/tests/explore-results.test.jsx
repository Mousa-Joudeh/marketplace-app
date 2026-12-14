import { expect, it } from "vitest";
import { catalogPage } from "../../catalog/catalog-api.js";
import { marketplaceSearchParams } from "../../search/marketplace-search.js";
import { exploreParams, parseExploreParams } from "../use-explore-results.js";

it("preserves search and compatible filters when changing categories", () => {
	const filters = new URLSearchParams("city=Amman&sort=-rating&min_capacity=4&price_unit=hourly&min_price=10");
	const params = exploreParams(" film ", "services", filters);
	expect(params.toString()).toBe("q=film&type=services&city=Amman&sort=-rating");
	expect(exploreParams("film", "all", params).toString()).toBe("q=film");
});

it("validates the canonical URL before using it for an API request", () => {
	const params = new URLSearchParams({
		q: " 🎞".trim() + "ف".repeat(101),
		type: "companies",
		search: "ignored",
		sort: "price",
		page: "1001",
		listing_type: "private",
		min_rating: "5.1",
	});
	const result = parseExploreParams(params);
	expect(result.type).toBe("companies");
	expect(Array.from(result.query)).toHaveLength(100);
	expect(result.filters.size).toBe(0);
	expect(marketplaceSearchParams("", "ar", 3).toString()).toBe("per_page=3&lang=ar");
});

it("retains server totals on a bounded listing preview", () => {
	const preview = catalogPage("spaces", {
		data: [{ id: 1, slug: "studio", title: "Studio", type: "spaces" }],
		meta: { total: 73, current_page: 1, last_page: 25 },
	});
	expect(preview.listings).toHaveLength(1);
	expect(preview.meta.total).toBe(73);
	expect(() => catalogPage("spaces", { data: preview.listings })).toThrow();
});
