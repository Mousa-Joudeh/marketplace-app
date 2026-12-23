import { expect, it, vi } from "vitest";
vi.mock("@/components/layout/page-heading", () => ({}));
vi.mock("@/components/ui/button", () => ({}));
vi.mock("@/components/ui/card", () => ({}));
vi.mock("@/services/api/client", () => ({}));
vi.mock("@/services/admin", () => ({ mockMode: false }));
import { privacyDecision } from "../customer-privacy.jsx";
const row = { customer_id: "23", request: { status: "pending", id: "test-request" } };
it("binds export approval to the selected request", () => {
	expect(privacyDecision("export", row, "approved")).toEqual({
		path: "/api/admin/customer-privacy/23/export",
		body: { request_id: "test-request", decision: "approved" },
	});
});
it("only acknowledges deletion and refuses stale decisions", () => {
	expect(privacyDecision("deletion", row, "acknowledged").body.decision).toBe("acknowledged");
	expect(() => privacyDecision("deletion", row, "approved")).toThrow();
	expect(() =>
		privacyDecision("export", { ...row, request: { ...row.request, status: "approved" } }, "rejected"),
	).toThrow();
});
