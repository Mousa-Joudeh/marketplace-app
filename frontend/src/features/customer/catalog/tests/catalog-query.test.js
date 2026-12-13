import { describe, expect, it } from "vitest";
import { catalogApiQuery, parseCatalogQuery, updateCatalogQuery } from "../catalog-query.js";
import { recentlyViewed, recordViewed } from "../recently-viewed.js";

describe("catalog URL and API contract", () => {
	it("normalizes repeated amenities, pagination, and type-specific parameters", () => {
		const url = new URLSearchParams(
			"search=studio&min_capacity=8&amenities%5B%5D=Wi-Fi&amenities%5B%5D=Wi-Fi&location_mode=remote&page=2",
		);
		const values = parseCatalogQuery("spaces", url);
		expect(values).toEqual({ search: "studio", min_capacity: "8", amenities: ["Wi-Fi"], page: 2 });
		expect(new URLSearchParams(catalogApiQuery(values, "ar")).getAll("amenities[]")).toEqual(["Wi-Fi"]);
		expect(new URLSearchParams(catalogApiQuery(values, "ar")).get("lang")).toBe("ar");
		expect(catalogApiQuery(values, "ar")).toContain("image_limit=5");
		expect(updateCatalogQuery("spaces", url, { search: "daylight" }).has("page")).toBe(false);
		expect(updateCatalogQuery("spaces", url, { page: 3 }).get("page")).toBe("3");
	});

	it("uses comparable rates and rejects unsupported sorting and parameters", () => {
		const url = new URLSearchParams("sort=-price&min_price=10&max_price=500&equipment_category=tripods");
		expect(parseCatalogQuery("spaces", url)).toEqual({});
		expect(parseCatalogQuery("services", url)).toEqual({});
		expect(parseCatalogQuery("packages", url)).toEqual({ sort: "-price", min_price: "10", max_price: "500" });
		url.set("price_unit", "daily");
		expect(parseCatalogQuery("spaces", url)).toEqual({
			sort: "-price",
			price_unit: "daily",
			min_price: "10",
			max_price: "500",
		});
		expect(catalogApiQuery({ price_unit: "daily" }, "en")).toContain("min_price=0");
		url.set("pricing_unit", "fixed");
		expect(parseCatalogQuery("services", url)).toEqual({
			sort: "-price",
			pricing_unit: "fixed",
			min_price: "10",
			max_price: "500",
		});
		expect(
			parseCatalogQuery(
				"packages",
				new URLSearchParams("sort=recommended&included_space=studio&min_rating=4.5&min_price=2.50"),
			),
		).toEqual({
			included_space: "studio",
			min_rating: "4.5",
			min_price: "2.50",
		});
	});
});

it("bounds recent public identifiers and drops malformed storage", () => {
	let value;
	const storage = {
		getItem: () => value,
		setItem: (_, next) => {
			value = next;
		},
	};
	for (let index = 0; index < 8; index++) recordViewed("spaces", "studio-" + index, storage);
	recordViewed("services", "editing", storage);
	recordViewed("spaces", "studio-6", storage);
	recordViewed("spaces", "https://outside.example", storage);
	expect(recentlyViewed("spaces", storage)).toEqual(["studio-6", "studio-7", "studio-5", "studio-4", "studio-3"]);
	expect(recentlyViewed("services", storage)).toEqual(["editing"]);
	expect(Object.keys(JSON.parse(value)[0])).toEqual(["kind", "slug", "at"]);
	value = "{";
	expect(recentlyViewed("spaces", storage)).toEqual([]);
});
