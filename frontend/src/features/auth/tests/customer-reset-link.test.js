import { matchRoutes } from "react-router";
import { expect, it, vi } from "vitest";
import { customerResetPath, scrubCustomerResetUrl } from "../customer-reset-link.js";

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
