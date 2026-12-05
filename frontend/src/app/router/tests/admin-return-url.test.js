import { describe, expect, it } from "vitest";
import { resolveAdminDestination, resolveAdminReturnUrl } from "../admin-return-url.js";

const protectedRoutes = [
	{
		path: "/admin",
		children: [{ index: true }, { path: "settings" }, { path: "bookings/:id" }, { path: "*" }],
	},
];

describe("Admin return URL", () => {
	it.each([
		["/bookings/42?view=notes#summary", "/admin/bookings/42?view=notes#summary"],
		["/admin/bookings/42?view=notes#summary", "/admin/bookings/42?view=notes#summary"],
		["/admin/profile?tab=account#details", "/admin/settings?tab=account&section=profile#details"],
		["/profile/?tab=account#details", "/admin/settings?tab=account&section=profile#details"],
		["/?tab=operations#summary", "/admin?tab=operations#summary"],
	])("preserves or canonicalizes %s", (value, expected) => {
		expect(resolveAdminReturnUrl(value, protectedRoutes)).toBe(expected);
	});

	it.each([
		undefined,
		{},
		"",
		"bookings/42",
		"https://example.test/",
		"//example.test/",
		"/\\example.test/",
		"/%2fexample.test/",
		"/bookings/%5cexample.test",
		"/\n/example.test",
		"/admin/sign-in",
		"/admin/auth/sign-in",
		"/admin/auth/mfa",
		"/admin/auth/forgot-password",
		"/admin/auth/reset-password",
		"/admin/reset-password",
		"/admin/auth/reset-password/fixture-token",
		"/sign-in",
		"/not-registered",
		"/api/admin/me",
	])("falls back for %s", (value) => {
		expect(resolveAdminReturnUrl(value, protectedRoutes)).toBe("/admin");
		expect(resolveAdminDestination(value, protectedRoutes)).toBeNull();
	});
});
