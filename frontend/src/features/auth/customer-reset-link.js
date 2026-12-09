export const customerResetPath = "/auth/reset-password";

export function scrubCustomerResetUrl(location, history) {
	const { pathname, search, hash } = location;
	const path = pathname.toLowerCase().replace(/\/$/, "");
	if (path !== "/reset-password" && path !== customerResetPath) {
		return;
	}
	if (pathname !== customerResetPath || search || hash) {
		history.replaceState(null, "", customerResetPath);
	}
}
