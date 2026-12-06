import { describe, expect, it, vi } from "vitest";

vi.mock("@/config/admin-navigation", () => ({}));
vi.mock("@/components/layout/page-heading", () => ({}));
vi.mock("@/services/api/resources", () => ({}));
vi.mock("@/components/ui/button", () => ({}));
vi.mock("@/components/ui/card", () => ({}));
vi.mock("@/components/ui/checkbox", () => ({}));
vi.mock("@/components/ui/input", () => ({}));
vi.mock("@/components/ui/label", () => ({}));
vi.mock("@/components/ui/skeleton", () => ({}));
vi.mock("@/components/ui/textarea", () => ({}));
vi.mock("@/components/ui/alert-dialog", () => ({}));
vi.mock("@/store/notifications", () => ({}));
vi.mock("../../resources/resources", () => ({}));

import { reviewDecisionBody } from "../../resources/resource-detail";

describe("provider review", () => {
	it.each(["approved", "rejected"])("sends the reviewed revision with a %s decision", (status) => {
		expect(reviewDecisionBody(status, "Evidence reviewed", 4)).toEqual({
			status,
			reason: "Evidence reviewed",
			application_revision: 4,
		});
	});

	it("omits the revision for legacy providers", () => {
		expect(reviewDecisionBody("approved", "Evidence reviewed", 0)).toEqual({
			status: "approved",
			reason: "Evidence reviewed",
		});
	});
});
