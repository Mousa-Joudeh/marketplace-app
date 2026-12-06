import { ApiError, request } from "../../../services/api/client.js";

export function providerPath(path, filters = {}) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(filters)) {
		if (value !== "" && value != null) params.set(key, value);
	}
	return path + (params.size ? "?" + params : "");
}

export async function providerWrite(path, method, body, signal) {
	const send = () => request(path, { method, body, signal });
	try {
		return await send();
	} catch (error) {
		if (error.status !== 419) throw error;
		await request("/sanctum/csrf-cookie", { signal });
		return send();
	}
}

function csrfToken() {
	const prefix = "XSRF-TOKEN=";
	const entry = document.cookie.split("; ").find((value) => value.startsWith(prefix));
	return decodeURIComponent(entry?.slice(prefix.length) ?? "");
}

async function mediaResponse(response) {
	const type = response.headers.get("content-type") ?? "";
	const body = type.includes("application/json") ? await response.json().catch(() => null) : null;
	if (!response.ok) {
		const retryAfter = response.headers.get("retry-after");
		const error = new ApiError(response.status, workspaceError({ status: response.status }), body?.errors);
		if (retryAfter && /^\d+$/.test(retryAfter)) error.retryAt = Date.now() + Number(retryAfter) * 1000;
		throw error;
	}
	if (response.status === 204) return null;
	if (!body) throw new Error("The server did not return the expected response.");
	return body;
}

export async function providerUpload(path, values, { patch = false, signal } = {}) {
	if (!path.startsWith("/api/provider/")) throw new Error("Invalid Provider upload path.");
	const body = new FormData();
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined) continue;
		body.set(
			key,
			value instanceof Blob ? value : value == null ? "" : typeof value === "boolean" ? Number(value) : value,
		);
	}
	if (patch) body.set("_method", "PATCH");
	await request("/sanctum/csrf-cookie", { signal });
	const send = () =>
		fetch(path, {
			method: "POST",
			body,
			signal,
			credentials: "same-origin",
			redirect: "error",
			cache: "no-store",
			headers: { Accept: "application/json", "X-XSRF-TOKEN": csrfToken() },
		});
	let response = await send();
	if (response.status === 419) {
		await request("/sanctum/csrf-cookie", { signal });
		response = await send();
	}
	return mediaResponse(response);
}

export const imageAccept = "image/jpeg,image/png,image/webp";

export function imageValidation(file) {
	if (!file || file.size < 1) return "Choose an image.";
	if (!imageAccept.split(",").includes(file.type)) return "Use a JPEG, PNG or WebP image.";
	if (file.size > 5 * 1024 * 1024) return "The image must be 5 MiB or smaller.";
	return "";
}

export function providerPagination(meta) {
	const page = meta.current_page ?? meta.page;
	const perPage = meta.per_page;
	return {
		...meta,
		current_page: page,
		from: meta.from ?? (meta.total && page <= meta.last_page ? (page - 1) * perPage + 1 : null),
		to: meta.to ?? (page <= meta.last_page ? Math.min(page * perPage, meta.total) : null),
	};
}

export function workspaceError(
	error,
	conflict = "This change conflicts with the current record. Review it and try again.",
) {
	const fieldErrors =
		error?.status === 422
			? Object.values(error.errors ?? {})
					.flat()
					.filter((text) => typeof text === "string")
			: [];
	if (fieldErrors.length) return fieldErrors.join(" ");
	const messages = {
		401: "Your session has ended. Sign in again.",
		403: "Your Provider account cannot access this action.",
		404: "This record is unavailable or no longer accessible.",
		409: conflict,
		419: "The session could not be refreshed. Try again.",
		422: "Check the submitted fields.",
		423: "Confirm your password to continue.",
		429: "Too many attempts. Wait before trying again.",
		503: "The service is temporarily unavailable.",
	};
	return messages[error?.status] ?? "Could not complete the request. Try again.";
}
