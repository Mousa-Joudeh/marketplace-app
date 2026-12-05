import { afterEach, describe, expect, it, vi } from "vitest";
import { capturePasswordResetLink, clearPasswordResetLink, readPasswordResetLink } from "../password-reset-link.js";

afterEach(clearPasswordResetLink);

describe("password reset links", () => {
	const clean = "/admin/auth/reset-password";
	const email = "fixture+tag@example.test";
	const token = "synthetic-token";
	const query = "email=" + encodeURIComponent(email);

	it.each([
		"/admin/reset-password#" + query + "&token=" + token,
		"/admin/reset-password/" + token + "?" + query,
		clean + "/" + token + "?" + query,
	])("scrubs recovery credentials before exposing them", (path) => {
		const history = { replaceState: vi.fn(() => expect(readPasswordResetLink()).toBeNull()) };
		capturePasswordResetLink(new URL(path, "https://example.test"), history);
		expect(history.replaceState).toHaveBeenCalledWith(null, "", clean);
		expect(readPasswordResetLink()).toEqual({ email, token });
		capturePasswordResetLink(new URL(clean, "https://example.test"), history);
		expect(readPasswordResetLink()).toBeNull();
	});

	it.each([
		"/admin/reset-password#" + query,
		"/admin/reset-password#" + query + "&token=one&token=two",
		"/admin/reset-password#email=invalid&token=" + token,
		"/admin/reset-password/%FF?" + query,
	])("scrubs and rejects invalid credentials", (path) => {
		const history = { replaceState: vi.fn() };
		capturePasswordResetLink(new URL(path, "https://example.test"), history);
		expect(history.replaceState).toHaveBeenCalledWith(null, "", clean);
		expect(readPasswordResetLink()).toBeNull();
	});

	it("preserves unrelated paths, queries and fragments", () => {
		const history = { replaceState: vi.fn() };
		capturePasswordResetLink(new URL("/bookings/42?view=notes#summary", "https://example.test"), history);
		expect(history.replaceState).not.toHaveBeenCalled();
		expect(readPasswordResetLink()).toBeNull();
	});
});
