import { request } from "../../../../services/api/client.js";
import { providerPath, providerUpload, providerWrite } from "../../shared/provider-workspace.api.js";

const profile = "/api/provider/profile";
const portfolio = profile + "/portfolio";
const publicProfile = (slug) => "/api/providers/" + encodeURIComponent(slug);
function portfolioItem(id) {
	if (!/^\d+$/.test(String(id))) throw new Error("Invalid portfolio item.");
	return portfolio + "/" + id;
}

export const providerBusiness = {
	profile: (signal) => request(profile, { signal }),
	updateProfile: (body) => providerWrite(profile, "PATCH", body),
	publicProfile: (slug, signal) => request(publicProfile(slug), { signal }),
	portfolio: (filters, signal) => request(providerPath(portfolio, filters), { signal }),
	publicPortfolio: (slug, filters, signal) =>
		request(providerPath(publicProfile(slug) + "/portfolio", filters), { signal }),
	savePortfolio(values, id, signal) {
		const path = id == null ? portfolio : portfolioItem(id);
		return values.image
			? providerUpload(path, values, { patch: id != null, signal })
			: providerWrite(path, id == null ? "POST" : "PATCH", values, signal);
	},
	removePortfolio: (id) => providerWrite(portfolioItem(id), "DELETE"),
};
