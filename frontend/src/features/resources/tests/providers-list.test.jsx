import { describe, expect, it } from "vitest";
import {
	providerComparison,
	providerInitials,
	providerListFilters,
	providerRecordPage,
	providerTabs,
} from "../resources";

describe("Providers list contracts", () => {
	it("defaults to all and sends only supported list filters", () => {
		expect(providerTabs.map(({ value }) => value)).toEqual(["all", "approved", "pending", "rejected", "draft"]);
		expect(providerListFilters(new URLSearchParams("size=50&sort=name&status=unknown"))).toEqual({ status: "all" });
	});

	it("reads search, account status and the exact Overview window from the URL", () => {
		const params = new URLSearchParams({
			search: " Amman ",
			account_status: "suspended",
			marketplace_metric: "new_provider_profiles",
			period_from: "2026-12-01T21:00:00Z",
			period_before: "2026-12-02T21:00:00Z",
		});
		params.set("status", "draft");
		expect(providerListFilters(params)).toEqual({
			...Object.fromEntries(params),
			search: "Amman",
		});
	});

	it("sorts the entire result before slicing pages", () => {
		const rows = [
			{ id: 1, display_name: "Zinc" },
			{ id: 2, display_name: "Cedar" },
			{ id: 3, display_name: "Amber" },
		];
		const sort = { id: "display_name", desc: false };
		expect(providerRecordPage(rows, { status: "all" }, sort, 1, 2).data.map(({ id }) => id)).toEqual([3, 2]);
		expect(providerRecordPage(rows, { status: "all" }, sort, 2, 2).data.map(({ id }) => id)).toEqual([1]);
		expect(rows[0].id).toBe(1);
	});

	it("combines the approval picker with the tab and other local filters", () => {
		const rows = [
			{ id: 1, approval_status: "approved", city: "Amman" },
			{ id: 2, approval_status: "pending", city: "Amman" },
			{ id: 3, approval_status: "approved", city: "Irbid" },
		];
		const filters = providerListFilters(new URLSearchParams("status=all&approval_status=approved&search=AMMAN"));
		const sort = { id: "city", desc: false };
		expect(providerRecordPage(rows, filters, sort, 1, 10, new Set(["1", "2"])).data.map(({ id }) => id)).toEqual([
			1,
		]);
		expect(providerRecordPage(rows, { ...filters, status: "pending" }, sort, 1, 10).total).toBe(0);
	});

	it("drops incomplete period filters and excludes date bounds from snapshots", () => {
		expect(providerListFilters(new URLSearchParams("marketplace_metric=new_provider_profiles"))).toEqual({
			status: "all",
		});
		expect(
			providerListFilters(new URLSearchParams("marketplace_metric=approved_active_providers&period_from=unused")),
		).toEqual({
			status: "all",
			marketplace_metric: "approved_active_providers",
		});
		expect(providerListFilters(new URLSearchParams({ search: "x".repeat(101) })).search).toHaveLength(100);
	});

	it("provides initials for single names, multiple words and missing names", () => {
		expect(providerInitials("  Amman   Film Studio ")).toBe("AS");
		expect(providerInitials("ستوديو")).toBe("س");
		expect(providerInitials(" ")).toBe("?");
	});

	it("keeps absolute changes for zero baselines and suppresses missing comparisons", () => {
		expect(providerComparison({ percent_change: 25, absolute_change: 1 })).toBe("+25%");
		expect(providerComparison({ percent_change: null, absolute_change: 3 })).toBe("+3");
		expect(providerComparison({ percent_change: null, absolute_change: null })).toBeNull();
		expect(providerComparison(null)).toBeNull();
	});
});
