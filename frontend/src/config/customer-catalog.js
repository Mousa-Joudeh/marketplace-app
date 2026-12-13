export const catalogPaths = Object.freeze({ spaces: "/spaces", services: "/services", packages: "/packages" });
export const catalogKinds = Object.keys(catalogPaths);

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
