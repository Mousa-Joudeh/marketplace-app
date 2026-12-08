import { beforeEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { providerPagination, providerWrite } from "../../shared/provider-workspace.api.js";
import { providerSecurity } from "../api/provider-security.api.js";
vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

it("sends opaque session references unchanged and rejects authority overrides", async () => {
	await providerSecurity.revoke("opaque_-123");
	expect(request).toHaveBeenCalledWith("/api/provider/sessions/opaque_-123", {
		method: "DELETE",
		body: undefined,
		signal: undefined,
	});
	expect(() => providerSecurity.revoke("../other")).toThrow("Invalid session reference");
	expect(providerPagination({ page: 2, last_page: 2, per_page: 15, total: 20 })).toMatchObject({
		current_page: 2,
		from: 16,
		to: 20,
	});
});

it("uses the installed Fortify recovery and confirmation endpoints", async () => {
	await providerSecurity.confirmEnrollment("123456");
	await providerSecurity.regenerateCodes();
	expect(request.mock.calls.map(([path, { method }]) => [path, method])).toEqual([
		["/user/confirmed-two-factor-authentication", "POST"],
		["/user/two-factor-recovery-codes", "POST"],
	]);
});

it("preserves Fortify's empty QR response before a secret exists", async () => {
	request.mockResolvedValueOnce([]);
	await expect(providerSecurity.qr()).resolves.toEqual([]);
	expect(request).toHaveBeenCalledOnce();
});

it.each([401, 403, 422])("propagates password confirmation status %s without retry", async (status) => {
	request.mockRejectedValueOnce({ status });
	await expect(providerSecurity.confirmPassword("fixture")).rejects.toMatchObject({ status });
	expect(request).toHaveBeenCalledOnce();
});

it("refreshes CSRF after 419 only, with 423 available to drive a password challenge", async () => {
	request.mockRejectedValueOnce({ status: 419 }).mockResolvedValue(null);
	await providerWrite("/user/password", "PUT", { password: "example" });
	expect(request.mock.calls.map(([path]) => path)).toEqual([
		"/user/password",
		"/sanctum/csrf-cookie",
		"/user/password",
	]);
	request.mockReset().mockRejectedValueOnce({ status: 423 });
	await expect(providerSecurity.regenerateCodes()).rejects.toMatchObject({ status: 423 });
	expect(request).toHaveBeenCalledTimes(1);
});
