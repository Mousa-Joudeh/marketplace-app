import { request } from "../../../../services/api/client.js";
import { providerPath, providerWrite } from "../../shared/provider-workspace.api.js";

const path = "/api/provider/availability";
function rulePath(id) {
	if (!/^\d+$/.test(String(id))) throw new Error("Invalid availability rule.");
	return path + "/" + id;
}
export const providerAvailability = {
	rules: (filters, signal) => request(providerPath(path, filters), { signal }),
	slots: (filters, signal) => request(providerPath(path + "/slots", filters), { signal }),
	save: (id, body) => providerWrite(id == null ? path : rulePath(id), id == null ? "POST" : "PATCH", body),
	remove: (id) => providerWrite(rulePath(id), "DELETE"),
};
