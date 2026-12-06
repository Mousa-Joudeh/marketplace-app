import { request } from "../../../../services/api/client.js";
import { providerPath, providerWrite } from "../../shared/provider-workspace.api.js";
import { periodFilters } from "../utils/provider-reporting-model.js";

const root = "/api/provider";
const read = (path, filters, signal) => request(providerPath(root + path, filters), { signal });

export const providerReporting = {
	finance: (period, signal) => read("/finance/summary", periodFilters(period), signal),
	reviews: ({ from, until, rating, sort, page }, signal) =>
		read("/reviews", { from, until, rating, sort, page }, signal),
	reviewSummary: ({ from, until, rating }, signal) => read("/reviews/summary", { from, until, rating }, signal),
	reply(id, reply, signal) {
		if (!/^[1-9]\d*$/.test(String(id))) throw new Error("Invalid review identifier.");
		return providerWrite(root + "/reviews/" + id + "/reply", "POST", { reply }, signal);
	},
};
