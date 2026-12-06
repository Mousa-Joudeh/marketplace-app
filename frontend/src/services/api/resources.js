import { request } from "./client";
import { resourcePath } from "@/features/resources/resources";
import { mockMode, admin } from "../admin";

const loadMock = () => import("../mock/resources");
const url = (type, id) => resourcePath(type) + (id == null ? "" : "/" + id);

async function write(path, method, body) {
	try {
		return await request(path, { method, body });
	} catch (error) {
		if (error.status !== 419) throw error;
		await request("/sanctum/csrf-cookie");
		return request(path, { method, body });
	}
}

export const records = {
	async list(type, params, signal) {
		if (!mockMode) return request(url(type) + "?" + new URLSearchParams(params), { signal });
		await admin.me();
		return (await loadMock()).list(type, params);
	},
	async detail(type, id, signal) {
		if (!mockMode) return request(url(type, id), { signal });
		await admin.me();
		return (await loadMock()).detail(type, id);
	},
	async providerApplication(id, signal) {
		if (!mockMode) return request(url("providers", id) + "/application", { signal });
		const { data } = await records.detail("providers", id, signal);
		return { data: { approval_status: data.approval_status, application_revision: 0 } };
	},
	async write(type, id, method, body, action) {
		if (!mockMode) return write(url(type, id) + (action ? "/" + action : ""), method, body);
		await admin.me();
		return (await loadMock()).mutate(type, id, method, body);
	},
};
