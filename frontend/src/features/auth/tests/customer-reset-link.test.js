import { captureCustomerVerification, takeVerificationPath } from "../customer-reset-link.js";
import { matchRoutes } from "react-router";
import { expect, it, vi } from "vitest";
import { readCustomerRecovery, customerResetPath, scrubCustomerResetUrl } from "../customer-reset-link.js";

const recoveryRoutes = [{ path: customerResetPath }, { path: "/reset-password" }];

it.each([
	"/reset-password#email=customer%40example.test&token=example",
	"/auth/reset-password?token=example#email=customer%40example.test",
	"/AUTH/RESET-PASSWORD/?email=customer%40example.test&token=example",
	"/auth/%72eset-password#token=example",
	"/auth/reset-password//?token=example",
	"/%61UTH/%52ESET-PASSWORD///#token=example",
	"/%72eset-password//#token=example",
	"/auth/%72eset-password",
])("replaces recognized recovery URL %s with the clean Customer URL", (path) => {
	const history = { replaceState: vi.fn() };
	const location = new URL(path, "https://capture.test");

	expect(matchRoutes(recoveryRoutes, location)).not.toBeNull();
	expect(scrubCustomerResetUrl(location, history)).toBeUndefined();
	expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(null, "", customerResetPath);
});

it.each([
	"/admin/reset-password#token=example",
	"/admin/auth/reset-password?token=example",
	"/provider/reset-password#token=example",
	"/provider/%72eset-password//#token=example",
	"/reset-password/example?token=example",
	"/auth/reset-password/extra#token=example",
	"/auth%2Freset-password#token=example",
	"/auth/reset-password%2F#token=example",
	"/auth/%2572eset-password#token=example",
	"/explore?token=unrelated",
])("leaves unrelated URL %s untouched", (path) => {
	const history = { replaceState: vi.fn() };
	const location = new URL(path, "https://capture.test");

	expect(matchRoutes(recoveryRoutes, location)).toBeNull();
	scrubCustomerResetUrl(location, history);
	expect(history.replaceState).not.toHaveBeenCalled();
});

it("leaves the clean Customer recovery URL untouched", () => {
	const history = { replaceState: vi.fn() };
	scrubCustomerResetUrl(new URL(customerResetPath, "https://capture.test"), history);
	expect(history.replaceState).not.toHaveBeenCalled();
});

it.each(["/auth/%reset-password#token=example", "/auth/reset-password/%E0%A4?token=example"])(
	"ignores malformed path encoding in %s without logging",
	(path) => {
		const history = { replaceState: vi.fn() };
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		try {
			expect(scrubCustomerResetUrl(new URL(path, "https://capture.test"), history)).toBeUndefined();
			expect(history.replaceState).not.toHaveBeenCalled();
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	},
);
it("keeps a single fragment in memory and clears it on a new entry", () => {
	const history = { replaceState: vi.fn() };
	for (const suffix of ["", "&token=b"]) {
		scrubCustomerResetUrl(
			new URL("https://capture.test/auth/reset-password#email=a%40b.test&token=a" + suffix),
			history,
		);
		expect(readCustomerRecovery()).toEqual(suffix ? undefined : { email: "a@b.test", token: "a" });
	}
});
it("consumes a signed customer verification link once and removes it from history", () => {
	const path = "/customer/email/verify/12/" + "a".repeat(40) + "?expires=1234&signature=" + "b".repeat(64);
	const history = { replaceState: vi.fn() };
	captureCustomerVerification(new URL(path, "https://capture.test"), history);
	expect(history.replaceState).toHaveBeenCalledWith(null, "", "/auth/login?resume=email-verification");
	expect(takeVerificationPath()).toBe(path);
	expect(takeVerificationPath()).toBe("/api/customer/email/verification-resume");
});
