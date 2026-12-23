import { matchPath } from "react-router";

export const customerResetPath = "/auth/reset-password";

let recovery;
export function readCustomerRecovery() {
	return recovery;
}
export function clearCustomerRecovery() {
	recovery = undefined;
}
export function scrubCustomerResetUrl(location, history) {
	clearCustomerRecovery();
	const { pathname, search, hash } = location;
	let path;
	try {
		// Decode once and preserve encoded separators, as required by the fixed recovery paths.
		path = decodeURI(pathname);
	} catch {
		return;
	}

	if (!matchPath(customerResetPath, path) && !matchPath("/reset-password", path)) {
		return;
	}
	const params = new URLSearchParams(hash.slice(1));
	const email = params.get("email"),
		token = params.get("token");
	if (
		!search &&
		params.getAll("email").length === 1 &&
		params.getAll("token").length === 1 &&
		email &&
		email.length <= 255 &&
		/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
		token &&
		/^[a-z0-9_-]{1,255}$/i.test(token)
	)
		recovery = { email, token };
	if (pathname !== customerResetPath || search || hash) {
		history.replaceState(null, "", customerResetPath);
	}
}
