import { describe, expect, it } from "vitest";
import { recordFieldValue, recordSections, recordStatus } from "../record-detail-fields";

describe("Admin record details", () => {
	it("defines primary and supporting sections for all approved resources", () => {
		expect(Object.keys(recordSections)).toEqual([
			"users",
			"providers",
			"categories",
			"spaces",
			"services",
			"packages",
		]);
		for (const { main, side } of Object.values(recordSections)) {
			const fields = [...main, ...side].flatMap(([, ...keys]) => keys);
			expect(main.length).toBeGreaterThan(0);
			expect(side.length).toBeGreaterThan(0);
			expect(fields).not.toContain("password");
			expect(fields).not.toContain("storage_key");
			expect(new Set(fields).size).toBe(fields.length);
		}
	});

	it("formats supported pricing, booleans and meaningful missing values", () => {
		const format = new Intl.NumberFormat(undefined, { style: "currency", currency: "JOD" });
		expect(recordFieldValue({ hourly_rate: "12.375" }, "hourly_rate")).toBe(format.format(12.375));
		expect(recordFieldValue({ daily_rate: null }, "daily_rate")).toBe("Rate not set");
		expect(recordFieldValue({ is_addon_only: false }, "is_addon_only")).toBe("No");
		expect(recordFieldValue({}, "email_verified_at")).toBe("Unverified");
		expect(recordFieldValue({}, "parent_id")).toBe("Top-level category");
	});

	it("reads nested fields and handles missing or non-displayable fields", () => {
		expect(recordFieldValue({ parent: { name: "Studio" } }, "parent.name")).toBe("Studio");
		expect(recordFieldValue({ amenities: ["Lights", "Parking"] }, "amenities")).toBe("Lights\nParking");
		expect(recordFieldValue({ amenities: [] }, "amenities")).toBe("None listed");
		expect(recordFieldValue({ description: { internal: "value" } }, "description")).toBe("Not provided");
	});

	it("derives identity badges from the resource status field", () => {
		expect(recordStatus("providers", { approval_status: "pending" })).toBe("pending");
		expect(recordStatus("categories", { is_active: false })).toBe("inactive");
		expect(recordStatus("spaces", { status: "published" })).toBe("published");
	});
});
