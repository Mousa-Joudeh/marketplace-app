import { request } from "../../../../services/api/client.js";
import { providerPath, providerUpload, providerWrite } from "../../shared/provider-workspace.api.js";

export const catalogTypes = ["spaces", "services", "equipment", "packages"];
const api = "/api/provider";
function catalogPath(type, id) {
	if (!catalogTypes.includes(type)) throw new Error("Invalid catalog resource.");
	if (id != null && !/^\d+$/.test(String(id))) throw new Error("Invalid resource identifier.");
	return api + "/" + type + (id == null ? "" : "/" + id);
}

export function catalogImagePath(type, id, image) {
	const resource = catalogPath(type, id).slice(api.length);
	if (image != null && !/^\d+$/.test(String(image))) throw new Error("Invalid image identifier.");
	return api + "/catalog" + resource + "/images" + (image == null ? "" : "/" + image);
}

export const providerCatalog = {
	categories: (filters, signal) => request(providerPath(api + "/categories", filters), { signal }),
	list: (type, filters, signal) => request(providerPath(catalogPath(type), filters), { signal }),
	item: (type, id, signal) => request(catalogPath(type, id), { signal }),
	save: (type, id, body) => providerWrite(catalogPath(type, id), id == null ? "POST" : "PATCH", body),
	remove: (type, id) => providerWrite(catalogPath(type, id), "DELETE"),
	compose(type, id, items) {
		const suffix = { spaces: "/equipment", services: "/equipment", packages: "/items" }[type];
		if (!suffix) throw new Error("This resource cannot contain catalog items.");
		return providerWrite(catalogPath(type, id) + suffix, "PUT", { items });
	},
	images: (type, id, signal) => request(catalogImagePath(type, id), { signal }),
	saveImage(type, id, image, values, signal) {
		const path = catalogImagePath(type, id, image);
		return values.file
			? providerUpload(path, values, { patch: image != null, signal })
			: providerWrite(path, "PATCH", values, signal);
	},
	removeImage: (type, id, image) => providerWrite(catalogImagePath(type, id, image), "DELETE"),
};
