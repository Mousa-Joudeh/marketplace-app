import { beforeEach, describe, expect, it, vi } from "vitest";
import { postWithCsrf, request } from "@/services/api/client";
import { adminSettingsApi } from "../api/admin-settings.api";

vi.mock("@/services/api/client", () => ({ postWithCsrf: vi.fn(), request: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

describe("Admin Settings API", () => {
	it("preserves the authenticated email on name updates", async () => {
		await adminSettingsApi.updateName("Fixture Administrator", "fixture@example.test");
		expect(request).toHaveBeenCalledExactlyOnceWith("/user/profile-information", {
			method: "PUT",
			body: { name: "Fixture Administrator", email: "fixture@example.test" },
		});
	});

	it("passes password confirmation through to the UI without replaying the action", async () => {
		const locked = { status: 423 };
		postWithCsrf.mockRejectedValueOnce(locked);
		await expect(adminSettingsApi.enable()).rejects.toBe(locked);
		expect(postWithCsrf).toHaveBeenCalledExactlyOnceWith("/user/two-factor-authentication");
	});

	it("refreshes CSRF once for a protected DELETE", async () => {
		request.mockRejectedValueOnce({ status: 419 });
		await adminSettingsApi.disable();
		expect(request.mock.calls.map(([url]) => url)).toEqual([
			"/user/two-factor-authentication",
			"/sanctum/csrf-cookie",
			"/user/two-factor-authentication",
		]);
	});

	it("reads setup data through cancellable explicit requests", async () => {
		const signal = new AbortController().signal;
		request.mockResolvedValueOnce({ svg: "<svg />" }).mockResolvedValueOnce({ secretKey: "fixture" });
		await expect(adminSettingsApi.setup(signal)).resolves.toEqual({ svg: "<svg />", secretKey: "fixture" });
		expect(request.mock.calls).toEqual([
			["/user/two-factor-qr-code", { signal }],
			["/user/two-factor-secret-key", { signal }],
		]);
	});
});
