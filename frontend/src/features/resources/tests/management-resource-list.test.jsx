import { describe, expect, it } from "vitest";
import {
	managementResetParams,
	managementResources,
	managementTabState,
	managementWindowKey,
	readManagementFilters,
	readManagementPage,
	readRecordDataset,
	readManagementSort,
	resourcePath,
	managementSortedPage,
} from "../resources";

const read = (kind, query) => readManagementFilters(kind, new URLSearchParams(query));

describe("Management API responses", () => {
	it("accepts a successful empty page and rejects error payloads", () => {
		const empty = { data: [], total: 0, last_page: 1 };
		expect(readManagementPage(empty)).toBe(empty);
		expect(() => readManagementPage({ message: "API error" })).toThrow("unexpected record list");
		expect(() => readManagementPage({ data: [], total: 0 })).toThrow("unexpected record list");
	});

	it("preserves server totals for a partial page", () => {
		const page = { data: [{ id: 31 }], total: 31, last_page: 3 };
		expect(readManagementPage(page)).toBe(page);
	});
});

describe("Management sorting", () => {
	it("loads every matching page and sorts before slicing the displayed page", async () => {
		const pages = [
			[
				{ id: 4, name: "Zinc" },
				{ id: 3, name: "Cedar" },
			],
			[
				{ id: 3, name: "Cedar" },
				{ id: 2, name: "Amber" },
			],
			[{ id: 1, name: "Birch" }],
		];
		const rows = await readRecordDataset(async (page) => ({ data: pages[page - 1], last_page: pages.length }));
		expect(managementSortedPage(rows, "name", false, 1, 2)).toMatchObject({
			data: [
				{ id: 2, name: "Amber" },
				{ id: 1, name: "Birch" },
			],
			total: 4,
			last_page: 2,
		});
		expect(managementSortedPage(rows, "name", true, 2, 2).data.map(({ id }) => id)).toEqual([1, 2]);
		expect(rows.map(({ id }) => id)).toEqual([4, 3, 2, 1]);
	});

	it("keeps sort out of API filters and falls back for an unsupported column", () => {
		const params = new URLSearchParams("sort=email&direction=desc&status=active");
		expect(readManagementSort("users", params).sorting).toEqual({ id: "email", desc: true });
		expect(readManagementFilters("users", params)).toEqual({ status: "active", filters: {} });
		expect(readManagementSort("users", new URLSearchParams("sort=password")).sorting).toEqual({
			id: "created_at",
			desc: true,
		});
	});

	it.each([
		["categories", "sort_order", false, "parent_id"],
		["spaces", "created_at", true, "daily_rate"],
		["services", "created_at", true, "pricing_unit"],
		["packages", "created_at", true, "price"],
	])("preserves the API default for %s and allows its column sorts", (kind, id, desc, column) => {
		expect(readManagementSort(kind, new URLSearchParams()).sorting).toEqual({ id, desc });
		expect(readManagementSort(kind, new URLSearchParams({ sort: column, direction: "asc" })).sorting).toEqual({
			id: column,
			desc: false,
		});
	});

	it("sorts decimal prices numerically, places missing values last, and reads related names", () => {
		const rows = [
			{ id: 1, daily_rate: "2.900", provider_profile: { display_name: "Cedar" } },
			{ id: 2, daily_rate: null, provider_profile: { display_name: "Amber" } },
			{ id: 3, daily_rate: "2.100", provider_profile: null },
		];
		expect(managementSortedPage(rows, "daily_rate", false, 1, 3).data.map(({ id }) => id)).toEqual([3, 1, 2]);
		expect(managementSortedPage(rows, "daily_rate", true, 1, 3).data.map(({ id }) => id)).toEqual([1, 3, 2]);
		expect(
			managementSortedPage(rows, "provider_profile.display_name", false, 1, 3).data.map(({ id }) => id),
		).toEqual([2, 1, 3]);
	});
});

describe("Management tab navigation", () => {
	it.each(["users", "categories", "spaces", "services", "packages"])(
		"starts with default filters and returns to the first page on %s tab changes",
		(kind) => {
			const [, destination] = managementResources[kind].tabs;
			const previous = new URLSearchParams("search=studio&page=3&size=25&role=provider&sort=name");
			const next = managementResetParams(destination.value, Number(previous.get("size")));
			expect(Object.fromEntries(next)).toEqual({ status: destination.value, size: "25" });
			expect(readManagementFilters(kind, next)).toEqual({ status: destination.value, filters: {} });
			const returned = managementResetParams("", 25);
			expect(Object.fromEntries(returned)).toEqual({ size: "25" });
			expect(readManagementFilters(kind, previous).filters.search).toBe("studio");
		},
	);

	it("gives only the active tab filtered count inputs and an indicator", () => {
		const filters = { status: "active", role: "provider", search: "studio" };
		expect(managementTabState("", "", filters)).toEqual({ filters, showIndicator: true, noMatches: false });
		expect(managementTabState("active", "", filters)).toEqual({
			filters: { status: "active" },
			showIndicator: false,
			noMatches: false,
		});
		expect(managementTabState("suspended", "", filters)).toEqual({
			filters: { status: "suspended" },
			showIndicator: false,
			noMatches: false,
		});
	});

	it("omits the dot for search and inherent status and removes it after reset", () => {
		const { status, filters } = read("users", "status=active&page=2&sort=name&search=studio");
		expect(managementTabState(status, status, filters)).toEqual({
			filters: { search: "studio", status: "active" },
			showIndicator: false,
			noMatches: false,
		});
		const reset = readManagementFilters("users", managementResetParams(status, 15));
		expect(managementTabState(status, reset.status, reset.filters)).toEqual({
			filters: { status: "active" },
			showIndicator: false,
			noMatches: false,
		});
	});

	it("resets the table selection boundary even for tabs with identical effective results", () => {
		const applied = { status: "active" };
		expect(managementWindowKey("", applied, 1, 15)).not.toBe(managementWindowKey("active", applied, 1, 15));
		expect(managementWindowKey("active", applied, 2, 15)).not.toBe(managementWindowKey("active", applied, 1, 15));
	});
});

describe("Users management", () => {
	it("keeps dropdown status separate from the selected tab", () => {
		expect(read("users", "status_filter=active&role=provider")).toEqual({
			status: "",
			filters: { status: "active", role: "provider" },
		});
		const conflicting = read("users", "status=suspended&status_filter=active");
		expect(conflicting).toEqual({
			status: "suspended",
			filters: { status: "active" },
		});
		expect(managementTabState("suspended", conflicting.status, conflicting.filters)).toEqual({
			filters: { status: "suspended" },
			showIndicator: true,
			noMatches: true,
		});
	});
	it("reads account status once and keeps compatible role and search filters", () => {
		expect(read("users", "status=suspended&role=provider&search=+Studio+&sort=name&size=50")).toEqual({
			status: "suspended",
			filters: { role: "provider", search: "Studio" },
		});
	});

	it("preserves the exact customer drill-down bounds", () => {
		const drilldown = {
			marketplace_metric: "returning_customers",
			period_from: "2026-12-01T21:00:00Z",
			period_before: "2026-12-08T21:00:00Z",
		};
		expect(read("users", drilldown).filters).toEqual(drilldown);
		expect(read("users", "marketplace_metric=returning_customers").filters).toEqual({});
		expect(read("users", "status=published&role=owner")).toEqual({ status: "", filters: {} });
	});

	it("uses the approved customer metrics and excludes email from exports", () => {
		const config = managementResources.users;
		expect(config.metrics.map(({ id, status }) => id ?? status)).toEqual([
			"",
			"active",
			"new_customer_accounts",
			"returning_customers",
		]);
		expect(config.metrics[2].trend_chart_id).toBe("customer_growth_trend");
		expect(config.columns).toContain("email");
		expect(config.exportColumns).not.toContain("email");
	});
});

describe("Categories management", () => {
	it("accepts a root or positive parent and supports both status tabs", () => {
		expect(read("categories", "parent_id=root&status=inactive")).toEqual({
			status: "inactive",
			filters: { parent_id: "root" },
		});
		expect(read("categories", "parent_id=12&status=active").filters).toEqual({ parent_id: "12" });
		expect(read("categories", "parent_id=-2").filters).toEqual({});
	});

	it("uses exactly three snapshot counts and the fields supplied by the list", () => {
		const { metrics, columns } = managementResources.categories;
		expect(metrics.map(({ status }) => status)).toEqual(["", "active", "inactive"]);
		expect(metrics.every(({ id, period }) => !id && !period)).toBe(true);
		expect(columns).toEqual(["name", "slug", "parent_id", "is_active", "sort_order"]);
	});
});

describe.each([
	["spaces", ["hourly_rate", "daily_rate"], "spaces_total"],
	["services", ["price", "pricing_unit"], "services_total"],
	["packages", ["price"], undefined],
])("%s management", (kind, prices, totalMetric) => {
	it("uses the shared catalog API and bounds the query to supported fields", () => {
		expect(resourcePath(kind)).toBe("/api/admin/catalog/" + kind);
		expect(
			read(kind, "status=published&provider_id=11&category_id=7&eligibility=eligible_published&sort=price"),
		).toEqual({
			status: "published",
			filters: { provider_id: "11", category_id: "7", eligibility: "eligible_published" },
		});
		expect(read(kind, "provider_id=-1&category_id=1e4&eligibility=anything&status=active")).toEqual({
			status: "",
			filters: {},
		});
	});

	it("separates eligible published metrics from status counts and exports the supported rates", () => {
		const { metrics, tabs, columns, exportColumns } = managementResources[kind];
		expect(tabs.map(({ value }) => value)).toEqual(["", "draft", "published", "hidden"]);
		expect(metrics).toHaveLength(4);
		expect(metrics[0].id).toBe(totalMetric);
		expect(metrics[1].status).toBe("published");
		expect(metrics[2].id).toBe("eligible_published_" + kind);
		expect(metrics[3].status).toBe("draft");
		expect(columns).toEqual(expect.arrayContaining(prices));
		expect(exportColumns).toEqual(columns);
		expect(columns).not.toContain("images");
	});
});
