import { beforeEach, expect, it, vi } from "vitest";
import { ApiError, postWithCsrf, request } from "../../../../services/api/client.js";
import { providerError, providerIdentity } from "../api/provider-identity.api.js";

vi.mock("../../../../services/api/client.js", { spy: true });

beforeEach(() => {
	vi.mocked(postWithCsrf).mockReset().mockResolvedValue(null);
	vi.mocked(request).mockReset().mockResolvedValue(null);
});

it("registers using the distinct Provider endpoint and initializes CSRF", async () => {
	const payload = { email: "provider@example.com", provider_type: "business" };
	await providerIdentity.register(payload);
	expect(postWithCsrf).toHaveBeenCalledWith("/api/provider/register", payload, true);
});

it("renews expired CSRF once for an application update", async () => {
	const payload = { legal_name: "Example" };
	vi.mocked(request).mockRejectedValueOnce(new ApiError(419, "Expired")).mockResolvedValue(null);
	await providerIdentity.update(payload);
	expect(request.mock.calls).toEqual([
		["/api/provider/onboarding", { method: "PATCH", body: payload }],
		["/sanctum/csrf-cookie"],
		["/api/provider/onboarding", { method: "PATCH", body: payload }],
	]);
});

it("uses a Provider-specific forbidden response", () => {
	expect(providerError(new ApiError(403, "Administrator access is required."))).toBe(
		"Your Provider account cannot complete this action.",
	);
});
