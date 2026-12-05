import { matchRoutes } from "react-router";
import { ADMIN_HOME_PATH, ADMIN_SETTINGS_PATH } from "../../config/admin-routes.js";

const INTERNAL_ORIGIN = "https://marketplace.invalid";

function containsControlCharacter(value) {
	return Array.from(value).some((character) => {
		const code = character.charCodeAt(0);
		return code < 32 || code === 127;
	});
}

export function resolveAdminDestination(value, protectedRoutes) {
	if (
		typeof value !== "string" ||
		!value.startsWith("/") ||
		value.startsWith("//") ||
		containsControlCharacter(value)
	)
		return null;

	const rawPath = value.split(/[?#]/, 1)[0];
	if (rawPath.includes("\\") || /%(?:2f|5c)/i.test(rawPath)) return null;

	const url = new URL(value, INTERNAL_ORIGIN);
	if (url.origin !== INTERNAL_ORIGIN) return null;

	const lowerPath = url.pathname.toLowerCase();
	const legacyProfile = ["/profile", "/profile/", "/admin/profile", "/admin/profile/"].includes(lowerPath);
	const adminPath = lowerPath === ADMIN_HOME_PATH || lowerPath.startsWith(ADMIN_HOME_PATH + "/");
	const pathname = legacyProfile
		? ADMIN_SETTINGS_PATH
		: adminPath
			? url.pathname
			: ADMIN_HOME_PATH + (url.pathname === "/" ? "" : url.pathname);
	const match = matchRoutes(protectedRoutes, pathname)?.at(-1);
	if (!match || match.route.path === "*") return null;

	if (legacyProfile) url.searchParams.set("section", "profile");
	return pathname + url.search + url.hash;
}

export function resolveAdminReturnUrl(value, protectedRoutes) {
	return resolveAdminDestination(value, protectedRoutes) ?? ADMIN_HOME_PATH;
}
