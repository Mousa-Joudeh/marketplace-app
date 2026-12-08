import { expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { catalogImagePath, providerCatalog } from "../api/provider-catalog.api.js";
import { catalogFilters, catalogPayload, compositionPayload } from "../utils/provider-catalog-model.js";
import { imageValidation } from "../../shared/provider-workspace.api.js";
vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));

it("returns authoritative composition rows from replace and propagates conflicts", async () => {
	const canonical = [{ id: 5, type: "equipment", quantity: 1, sort_order: 0, is_optional: false }];
	request.mockResolvedValueOnce({ data: canonical }).mockRejectedValueOnce({ status: 409 });
	await expect(providerCatalog.compose("spaces", 8, [{ id: 5, quantity: 1 }])).resolves.toEqual({ data: canonical });
	await expect(providerCatalog.compose("spaces", 8, [])).rejects.toMatchObject({ status: 409 });
});

it("queries active categories and packs bounded server-side catalog filters", () => {
	const filters = catalogFilters(
		new URLSearchParams("category_id=7&sort=-title&page=99999&per_page=51&search=hello"),
	);
	expect(filters).toMatchObject({ category_id: "7", sort: "-title", page: 10000, per_page: 15 });
	providerCatalog.categories({ search: "_%", page: 2 });
	expect(request).toHaveBeenCalledWith("/api/provider/categories?search=_%25&page=2", { signal: undefined });
});

it("accepts a daily-only space and omits the unchanged category on edit", () => {
	const body = catalogPayload(
		"spaces",
		{ category_id: 7 },
		{ hourly_rate: "", daily_rate: "49.125", amenities: "Wi-Fi\nNatural light" },
		"7",
		() => {},
	);
	expect(body).toMatchObject({ hourly_rate: null, daily_rate: "49.125", amenities: ["Wi-Fi", "Natural light"] });
	expect(body).not.toHaveProperty("category_id");
});

it("clears an onsite relationship when switching to remote", () => {
	const body = catalogPayload(
		"services",
		{ category_id: 5 },
		{ location_mode: "remote", space_id: "12", pricing_unit: "fixed", price: "45.050" },
		5,
		() => {},
	);
	expect(body).toMatchObject({ location_mode: "remote", space_id: null, price: "45.050" });
});

it("preserves atomic package composition and validates included and paid optional rows", () => {
	const included = { type: "spaces", id: 20, quantity: 9, is_optional: false, duration_minutes: "60" };
	const optional = {
		type: "equipment",
		id: 20,
		is_optional: true,
		quantity: 2,
		addon_price: "5.125",
		addon_pricing_unit: "per_hour",
	};
	expect(compositionPayload("packages", [included, optional])).toEqual([
		{
			type: "spaces",
			id: 20,
			quantity: 1,
			is_optional: false,
			duration_minutes: 60,
			sort_order: 0,
			addon_price: null,
			addon_pricing_unit: null,
			notes: null,
		},
		{
			type: "equipment",
			id: 20,
			quantity: 2,
			is_optional: true,
			duration_minutes: null,
			sort_order: 1,
			addon_price: "5.125",
			addon_pricing_unit: "per_hour",
			notes: null,
		},
	]);
	expect(() => compositionPayload("packages", [optional])).toThrow("Include at least one");
	expect(() => compositionPayload("packages", [included, included])).toThrow("duplicate");
	expect(() => compositionPayload("packages", [included, { ...optional, addon_pricing_unit: "" }])).toThrow(
		"pricing unit",
	);
	expect(compositionPayload("spaces", [optional])[0]).not.toHaveProperty("type");
});

it("restricts preview paths and accepts only supported image types within the size limit", () => {
	expect(catalogImagePath("equipment", 8, 12)).toBe("/api/provider/catalog/equipment/8/images/12");
	expect(() => catalogImagePath("equipment", 8, "../12")).toThrow("Invalid image identifier");
	expect(imageValidation({ type: "image/png", size: 5 * 1024 * 1024 })).toBe("");
	expect(imageValidation({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 })).toContain("5 MiB");
	expect(imageValidation({ type: "image/svg+xml", size: 300 })).toContain("WebP");
});
