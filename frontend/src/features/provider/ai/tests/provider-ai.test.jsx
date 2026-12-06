import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { providerAi } from "../api/provider-ai.api.js";
import { aiError, aiPayload, eligibleAiTools, visibleAiResult } from "../utils/provider-ai-tools.js";

vi.mock("../../../../services/api/client.js", async (original) => ({ ...(await original()), request: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it("keeps a completed result tied to the tool that ran when availability changes", () => {
	const data = { state: "completed", advice: ["Fixture"], evidence: {} };
	const result = { tool: "provider-profile", data };
	expect(visibleAiResult(result, "demand-forecast")).toBeNull();
	expect(visibleAiResult(result, "provider-profile")).toBe(data);
	expect(visibleAiResult(result, undefined)).toBe(data);
});

const dates = ["from", "until"];
const resource = ["resource_type", "resource_id"];
const period = { from: "2026-01-01", until: "2026-01-07" };
const listing = { resource_type: "services", resource_id: "17" };
const components = [
	{ type: "spaces", id: "5" },
	{ type: "equipment", id: "1" },
];
const scenarios = [
	["listing-description", resource, listing],
	["package-creation", ["components"], { components }],
	["business-performance", dates, period],
	[
		"scheduling",
		[...dates, ...resource, "unit", "duration_minutes"],
		{ ...period, ...listing, unit: "hourly", duration_minutes: 60 },
	],
	["demand-forecast", [], {}],
	["review-sentiment", dates, period],
	["customer-communication", ["booking_id"], { booking_id: "14" }],
	["marketing", resource, listing],
	["business-recommendations", dates, period],
	["provider-profile", [], {}],
	["business-data-question", dates, period],
];

function tool(id, inputs, limit = 2000) {
	return { id, description: "Fixture", inputs: ["text", ...inputs], max_text_length: limit };
}

const values = { ...period, text: " Test brief ", duration_minutes: "60" };
const selection = {
	resourceType: "services",
	resourceId: "17",
	components: components.map((item) => ({ ...item, title: "Fixture" })),
	bookingId: "14",
	unit: "hourly",
	durationRequired: true,
};

it.each(scenarios)("validates and sends only supported inputs for %s", async (id, inputs, scoped) => {
	const [definition] = eligibleAiTools([tool(id, inputs)]);
	const payload = aiPayload(definition, values, selection, period.from);
	expect(payload).toEqual({ text: "Test brief", ...scoped });
	request.mockResolvedValueOnce({ data: { state: "completed", advice: ["Check availability."], evidence: {} } });
	await expect(providerAi.invoke(id, payload)).resolves.toMatchObject({ state: "completed" });
	expect(request).toHaveBeenCalledExactlyOnceWith("/api/provider/ai/" + id, {
		method: "POST",
		body: payload,
		signal: undefined,
	});
});

it("fails closed for empty, unknown, or mismatched registries", async () => {
	expect(eligibleAiTools([tool("unsupported", []), tool("scheduling", [])])).toEqual([]);
	request.mockResolvedValueOnce({ data: [] });
	await expect(providerAi.tools()).resolves.toEqual([]);
	await expect(providerAi.invoke("../unsupported", {})).rejects.toThrow("Invalid AI tool");
	expect(request).toHaveBeenCalledTimes(1);
});

it("validates required briefs, optional date pairs, owned selections and component limits", () => {
	const [question, marketing, compose, draft] = eligibleAiTools([
		tool("business-data-question", dates, 12),
		tool("marketing", resource),
		tool("package-creation", ["components"]),
		tool("customer-communication", ["booking_id"]),
	]);
	expect(() => aiPayload(question, { text: "" }, selection)).toThrow("brief");
	expect(() => aiPayload(question, { text: "a".repeat(13) }, selection)).toThrow("brief");
	expect(() => aiPayload(question, { text: "brief", from: period.from }, selection)).toThrow("date");
	expect(aiPayload(marketing, { text: "" }, { resourceType: "" })).toEqual({});
	expect(() => aiPayload(compose, values, { components: Array(9).fill(components[0]) })).toThrow("one to eight");
	expect(() => aiPayload(draft, values, { bookingId: "../14" })).toThrow("owned booking");
});

it("enforces the seven-day window and includes duration only when required", () => {
	const [definition] = eligibleAiTools([tool("scheduling", [...dates, ...resource, "unit", "duration_minutes"])]);
	const payload = (patch, fields) =>
		aiPayload(definition, { ...values, ...fields }, { ...selection, ...patch }, period.from);
	expect(payload({ unit: "daily" })).not.toHaveProperty("duration_minutes");
	expect(payload({ unit: "fixed", durationRequired: false })).not.toHaveProperty("duration_minutes");
	expect(payload({ unit: "fixed" })).toHaveProperty("duration_minutes", 60);
	expect(() => payload({}, { duration_minutes: "45" })).toThrow("30-minute");
	expect(() => payload({}, { until: "2026-01-08" })).toThrow("seven");
	expect(() => payload({}, { from: "2025-12-31" })).toThrow("today");
});

it.each([401, 403, 404, 422, 429, 502, 503])("propagates %i without automatic invocation retry", async (status) => {
	const error = { status, errors: { text: ["Example validation error"] } };
	request.mockRejectedValueOnce(error);
	await expect(providerAi.invoke("provider-profile", {})).rejects.toBe(error);
	expect(request).toHaveBeenCalledTimes(1);
	expect(aiError(error)).toBeTruthy();
});

it("preserves the insufficient-evidence response", async () => {
	const state = { state: "insufficient_evidence", advice: [], evidence: [] };
	request.mockResolvedValueOnce({ data: state });
	await expect(providerAi.invoke("demand-forecast", {})).resolves.toBe(state);
});
