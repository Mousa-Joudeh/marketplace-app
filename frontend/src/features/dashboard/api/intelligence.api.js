import { postWithCsrf, request } from "@/services/api/client";

const insightsPath = "/api/admin/ai/insights";

export function readMarketplaceIntelligence(period, signal) {
	return request(insightsPath + "?" + new URLSearchParams(period), { signal });
}

export function generateMarketplaceAnalysis(period) {
	return postWithCsrf(insightsPath, { ...period, mode: "hybrid" });
}
