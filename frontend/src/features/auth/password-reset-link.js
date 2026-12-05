import { ADMIN_RESET_PASSWORD_PATH } from "../../config/admin-routes.js";

const legacyPath = /^\/admin\/(?:auth\/)?reset-password\/([^/]+)\/?$/i;
let recovery = null;

export function capturePasswordResetLink(location, history) {
	recovery = null;
	const { pathname, search, hash } = location;
	const path = pathname.toLowerCase().replace(/\/$/, "");
	const legacy = pathname.match(legacyPath);
	if (!legacy && path !== "/admin/reset-password" && path !== ADMIN_RESET_PASSWORD_PATH) return;

	if (pathname !== ADMIN_RESET_PASSWORD_PATH || search || hash)
		history.replaceState(null, "", ADMIN_RESET_PASSWORD_PATH);

	const params = new URLSearchParams(legacy ? search : hash.slice(1));
	const emails = params.getAll("email");
	const tokens = params.getAll("token");
	const email = emails[0];
	let token;
	try {
		token = legacy ? decodeURIComponent(legacy[1]) : tokens[0];
	} catch {
		return;
	}

	if (
		emails.length !== 1 ||
		tokens.length !== (legacy ? 0 : 1) ||
		!email ||
		email.length > 255 ||
		!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
		!token ||
		token.length > 255 ||
		!/^[a-z0-9_-]+$/i.test(token)
	)
		return;

	recovery = { email, token };
}

export function readPasswordResetLink() {
	return recovery;
}

export function clearPasswordResetLink() {
	recovery = null;
}
