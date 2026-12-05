import { request } from "@/services/api/client";

const activityPath = "/api/admin/activity";

export function activityPagePath(filters) {
	return activityPath + "?" + new URLSearchParams(filters);
}

export function activityCursorPath(link) {
	if (!link) return null;
	try {
		const url = new URL(link, "https://marketplace.invalid");
		if (url.pathname === activityPath && url.searchParams.has("cursor")) {
			return activityPath + url.search;
		}
	} catch {
		return null;
	}
	return null;
}

export function readMarketplaceActivity(path, signal) {
	return request(path, { signal });
}
