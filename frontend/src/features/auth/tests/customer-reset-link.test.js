import { expect, it, vi } from "vitest";
import { customerResetPath, scrubCustomerResetUrl } from "../customer-reset-link.js";

it.each([
	"/reset-password#email=customer%40example.test&token=example",
	"/auth/reset-password?token=example#email=customer%40example.test",
	"/AUTH/RESET-PASSWORD/?email=customer%40example.test&token=example",
])("replaces %s with the clean Customer recovery URL", (path) => {
	const history = { replaceState: vi.fn() };

	expect(scrubCustomerResetUrl(new URL(path, "https://capture.test"), history)).toBeUndefined();
	expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(null, "", customerResetPath);
});

it.each([
	"/auth/reset-password",
	"/admin/reset-password#token=example",
	"/admin/auth/reset-password?token=example",
	"/provider/reset-password#token=example",
	"/reset-password/example?token=example",
	"/explore?token=unrelated",
])("leaves %s untouched", (path) => {
	const history = { replaceState: vi.fn() };

	scrubCustomerResetUrl(new URL(path, "https://capture.test"), history);
	expect(history.replaceState).not.toHaveBeenCalled();
});
