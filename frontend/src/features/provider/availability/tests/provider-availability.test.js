import { expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { providerAvailability } from "../api/provider-availability.api.js";
import {
	ammanInput,
	availabilityScope,
	parseAmmanInput,
	ruleBody,
	slotUnits,
	validRuleDateRange,
} from "../utils/provider-availability-model.js";
vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));

it("converts local Amman midnight to the prior UTC day and round-trips it", () => {
	const value = parseAmmanInput("2026-12-06T00:15");
	expect(value).toBe("2026-12-05T21:15:00+00:00");
	expect(ammanInput(value)).toBe("2026-12-06T00:15");
	expect(() => parseAmmanInput("2026-02-30T15:00")).toThrow();
});

it("keeps 24:00 weekly and excludes resource scope when editing", () => {
	const values = { kind: "weekly_open", reason: "", day_of_week: "7", start_time: "22:00", end_time: "24:00" };
	const scope = { resource_type: "spaces", resource_id: 2 };
	expect(ruleBody(values, scope, false)).toMatchObject({ ...scope, day_of_week: 7, end_time: "24:00" });
	expect(ruleBody(values, scope, true)).not.toHaveProperty("resource_id");
	expect(() => ruleBody({ ...values, end_time: "01:00" }, scope, true)).toThrow("same day");
});

it("limits previews to supported units and 31 days", () => {
	expect(slotUnits("spaces", { hourly_rate: null, daily_rate: "90.000" })).toEqual([["daily", "Daily"]]);
	expect(slotUnits("services", { is_addon_only: true, pricing_unit: "fixed" })).toEqual([]);
	expect(slotUnits("packages", {})).toEqual([["fixed", "Fixed"]]);
	expect(validRuleDateRange("2026-12-01", "2026-12-31")).toBe(true);
	expect(validRuleDateRange("2026-12-01", "2027-01-01")).toBe(false);
	expect(availabilityScope(new URLSearchParams("resource_type=equipment&resource_id=1"))).toEqual({});
});

it("sends a daily slot request without duration", () => {
	providerAvailability.slots({
		resource_type: "spaces",
		resource_id: 7,
		unit: "daily",
		from: "2026-12-06",
		until: "2026-12-06",
	});
	expect(request).toHaveBeenCalledWith(
		"/api/provider/availability/slots?resource_type=spaces&resource_id=7&unit=daily&from=2026-12-06&until=2026-12-06",
		{ signal: undefined },
	);
});
