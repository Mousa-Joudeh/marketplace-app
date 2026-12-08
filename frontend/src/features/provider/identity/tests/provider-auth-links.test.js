import { expect, it, vi } from "vitest";
import {
	captureProviderAuthLink,
	clearProviderReset,
	readProviderReset,
	readProviderVerification,
} from "../utils/provider-auth-links.js";

it("captures only Provider recovery and strips its credentials from the visible address", () => {
	const history = { replaceState: vi.fn() };
	const location = { pathname: "/provider/reset-password", search: "", hash: "#email=a%40example.com&token=abc" };
	captureProviderAuthLink(location, history);
	expect(history.replaceState).toHaveBeenCalledWith(null, "", location.pathname);
	expect(readProviderReset()).toEqual({ email: "a@example.com", token: "abc" });
	clearProviderReset();
	expect(readProviderReset()).toBeNull();
	captureProviderAuthLink({ ...location, hash: location.hash + "&token=duplicate" }, history);
	expect(readProviderReset()).toBeNull();
});

it("preserves the signed verification path and exact query", () => {
	const history = { replaceState: vi.fn() };
	const pathname = "/email/verify/17/" + "a".repeat(40);
	const search = "?expires=1712345&signature=abc%2Bdef";
	captureProviderAuthLink({ pathname, search, hash: "" }, history);
	expect(readProviderVerification()).toBe(pathname + search);
	expect(history.replaceState).toHaveBeenCalledWith(null, "", "/provider/verify-email");
});
