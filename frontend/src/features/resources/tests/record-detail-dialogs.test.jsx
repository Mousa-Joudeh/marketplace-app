import { describe, expect, it, vi } from "vitest";

vi.mock("@/config/admin-navigation", () => ({}));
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
vi.mock("../../../services/api/client", () => ({}));

import { actionsFor, categoryDismissal, runDialogSubmission } from "../record-detail-actions";

describe("Admin record dialog guards", () => {
	it.each([
		[false, false, "close"],
		[false, true, "confirm"],
		[true, false, "wait"],
		[true, true, "wait"],
	])("handles dismissal with pending=%s and dirty=%s", (pending, dirty, decision) => {
		expect(categoryDismissal(pending, dirty)).toBe(decision);
	});

	it("accepts only one confirmation while a mutation is pending", async () => {
		const lock = { current: false };
		const pending = Promise.withResolvers();
		const submit = vi.fn(() => pending.promise);
		const first = runDialogSubmission(lock, submit);
		await runDialogSubmission(lock, submit);
		expect(submit).toHaveBeenCalledTimes(1);
		pending.resolve("saved");
		await expect(first).resolves.toBe("saved");
		expect(lock.current).toBe(false);
	});

	it("allows retry after a failed confirmation", async () => {
		const lock = { current: false };
		const submit = vi.fn().mockRejectedValueOnce(new Error("Linked category")).mockResolvedValueOnce("deleted");
		await expect(runDialogSubmission(lock, submit)).rejects.toThrow("Linked category");
		await expect(runDialogSubmission(lock, submit)).resolves.toBe("deleted");
		expect(submit).toHaveBeenCalledTimes(2);
	});
});
it("ties both cancellation decisions to the pending request", () => {
	const row = { status: "confirmed", cancellation_request: { state: "pending", id: "req1", requested_at: "legacy" } };
	const actions = actionsFor("bookings", row);
	row.cancellation_request.id = "req2";
	expect(actions.map((a) => [a.decision, a.requestId, a.reason])).toEqual([
		["approve", "req1", true],
		["reject", "req1", true],
	]);
	expect(actionsFor("bookings", { ...row, status: "cancelled" })).toEqual([]);
});
