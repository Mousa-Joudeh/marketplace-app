import { ApiError, postWithCsrf, request } from "../../../../services/api/client.js";

const onboarding = "/api/provider/onboarding";
const documents = onboarding + "/documents";

async function write(path, method, body) {
	try {
		return await request(path, { method, body });
	} catch (error) {
		if (error.status !== 419) throw error;
		await request("/sanctum/csrf-cookie");
		return request(path, { method, body });
	}
}

export const providerIdentity = {
	user: (signal) => request("/api/user", { signal }),
	application: (signal) => request(onboarding, { signal }),
	register: (body) => postWithCsrf("/api/provider/register", body, true),
	login: (body) => postWithCsrf("/login", body, true),
	logout: () => postWithCsrf("/logout"),
	mfa: (body) => postWithCsrf("/two-factor-challenge", body),
	forgot: (body) => postWithCsrf("/forgot-password", body, true),
	reset: (body) => postWithCsrf("/reset-password", body, true),
	verify: (path) => request(path),
	resend: () => postWithCsrf("/email/verification-notification"),
	update: (body) => write(onboarding, "PATCH", body),
	submit: () => postWithCsrf(onboarding + "/submit"),
	remove: (type) => write(documents + "/" + encodeURIComponent(type), "DELETE"),
	async upload(type, file) {
		await request("/sanctum/csrf-cookie");
		const cookie = document.cookie.split("; ").find((entry) => entry.startsWith("XSRF-TOKEN="));
		const data = new FormData();
		data.set("type", type);
		data.set("file", file);
		const response = await fetch(documents, {
			method: "POST",
			credentials: "same-origin",
			redirect: "error",
			headers: { Accept: "application/json", "X-XSRF-TOKEN": decodeURIComponent(cookie?.slice(11) ?? "") },
			body: data,
		});
		if (response.ok) return;
		const payload = await response.json().catch(() => null);
		throw new ApiError(response.status, "Could not upload the document.", payload?.errors);
	},
};

export function providerError(error) {
	const fieldError = Object.values(error.errors ?? {})
		.flat()
		.find((value) => typeof value === "string");
	if (error.status === 422 && fieldError) return fieldError;
	if (error.status === 403) return "Your Provider account cannot complete this action.";
	if (error.status === 409) return "The application changed. Review its current status before trying again.";
	return error.status ? error.message : "The request failed. Please try again.";
}
