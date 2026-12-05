import { describe, expect, it, vi } from "vitest";
import { request } from "../../../services/api/client.js";
import { canSearchAdmin, getSearchGroups, parseRecordSearch, searchAdmin } from "../api/admin-search.api";
import { getLocalGroups } from "../admin-commands";

vi.mock("../../../services/api/client.js", () => ({ request: vi.fn() }));

describe("Admin record search", () => {
	it("accepts the contract's one-digit IDs and bounded unicode text", () => {
		expect(["7", "studio", "😀".repeat(100)].every(canSearchAdmin)).toBe(true);
		expect(["", "s", "0", "😀".repeat(101)].some(canSearchAdmin)).toBe(false);
		expect(parseRecordSearch("Payment: PAY-10")).toEqual({ term: "PAY-10", payment: true, valid: true });
		expect(parseRecordSearch("payment:")).toEqual({ term: "", payment: true, valid: false });
	});

	it("uses the dedicated endpoint, requests only record groups, and forwards cancellation", async () => {
		const { signal } = new AbortController();
		request.mockResolvedValueOnce({ groups: {} });
		await expect(searchAdmin("Studio & Co", false, signal)).resolves.toEqual({ groups: {} });
		const [path, options] = request.mock.lastCall;
		const url = new URL(path, "https://example.test");
		expect(url.pathname).toBe("/api/admin/search");
		expect(url.searchParams.get("q")).toBe("Studio & Co");
		expect(url.searchParams.getAll("types[]")).toEqual([
			"providers",
			"users",
			"bookings",
			"categories",
			"spaces",
			"services",
			"packages",
		]);
		expect(options).toEqual({ signal });
	});

	it("only requests payment results after explicit opt-in", async () => {
		request.mockResolvedValueOnce({ groups: {} });
		await searchAdmin("PAY-007", true);
		const url = new URL(request.mock.lastCall[0], "https://example.test");
		expect(url.searchParams.get("q")).toBe("PAY-007");
		expect(url.searchParams.getAll("types[]")).toEqual(["payments"]);
	});

	it("preserves ranked items, validated destinations, statuses, and scalar filters", () => {
		const resolvePath = (path) => (["/users/7", "/users/8", "/payments/2"].includes(path) ? path : null);
		const data = {
			groups: {
				users: {
					has_more: true,
					items: [
						{
							id: "8",
							label: "Zoe",
							status: "active",
							destination: { path: "/users/8", filters: { search: "A & B", skip: {} } },
						},
						{ id: "7", label: "Amy", status: "suspended", destination: { path: "/users/7" } },
						{ id: "invalid", label: "External", destination: { path: "//external.example.test" } },
						{ id: "invalid-filter", label: "Invalid", destination: { path: "/users/7?unexpected=1" } },
					],
				},
				payments: { items: [{ id: "2", label: "PAY-2", destination: { path: "/payments/2" } }] },
				pages: { items: [{ id: "users", label: "Users", destination: { path: "/users" } }] },
			},
		};

		expect(getSearchGroups(data, resolvePath)).toEqual([
			{
				type: "users",
				label: "Users",
				hasMore: true,
				items: [
					{
						id: "users:8",
						label: "Zoe",
						status: "active",
						to: { pathname: "/users/8", search: "?search=A+%26+B" },
					},
					{ id: "users:7", label: "Amy", status: "suspended", to: { pathname: "/users/7", search: "" } },
				],
			},
		]);
		expect(getSearchGroups(data, resolvePath, true).map(({ type }) => type)).toEqual(["payments"]);
	});
});

describe("Local palette results", () => {
	it("matches aliases, filters by result type, and includes supported account navigation", () => {
		expect(getLocalGroups("dashboard", "pages")[0].items[0].to).toBe("/admin");
		expect(getLocalGroups("account identity", "pages")[0].items[0].to).toBe("/admin/settings?section=profile");
		expect(getLocalGroups("new catalog", "actions")[0].items[0].to).toBe("/admin/categories/new");
		expect(getLocalGroups("pending reservations", "actions")[0].items[0].to.search).toBe(
			"?type=upcoming_pending_bookings",
		);
		expect(getLocalGroups("", "records")).toEqual([]);
	});
});
