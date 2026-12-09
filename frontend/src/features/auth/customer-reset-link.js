import { matchPath } from "react-router";

export const customerResetPath = "/auth/reset-password";

export function scrubCustomerResetUrl(location, history) {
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
	if (pathname !== customerResetPath || search || hash) {
		history.replaceState(null, "", customerResetPath);
	}
}
