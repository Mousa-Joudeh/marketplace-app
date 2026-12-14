export const catalogPaths = Object.freeze({ spaces: "/spaces", services: "/services", packages: "/packages" });
export const catalogKinds = Object.keys(catalogPaths);
export const providerDirectoryPaths = Object.freeze({ creatives: "/creatives", companies: "/companies" });

export function providerDirectoryKindForPath(pathname) {
	return Object.keys(providerDirectoryPaths).find(
		(kind) => providerDirectoryPaths[kind] === pathname.replace(/\/$/, ""),
	);
}

export const providerRoute = "/providers/:slug";
export function providerPath(slug) {
	return isCatalogSlug(slug) ? "/providers/" + encodeURIComponent(slug) : null;
}

export function listingPath(kind, slug) {
	return catalogKinds.includes(kind) && isCatalogSlug(slug)
		? catalogPaths[kind] + "/" + encodeURIComponent(slug)
		: null;
}

export function listingKindForPath(pathname) {
	return catalogKinds.find(
		(kind) => pathname.startsWith(catalogPaths[kind] + "/") && /^\/[^/]+\/[^/]+\/?$/.test(pathname),
	);
}

export function catalogKindForPath(pathname) {
	return catalogKinds.find((kind) => catalogPaths[kind] === pathname.replace(/\/$/, ""));
}

export function homepageSearchPath(category = "all") {
	return "/?browse=" + category;
}

export function isCatalogSlug(value) {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= 255 &&
		value !== "." &&
		value !== ".." &&
		!/[/\\?#%\s]/.test(value)
	);
}
