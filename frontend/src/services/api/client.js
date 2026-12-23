import axios from "axios";

const client = axios.create({
	timeout: 60_000,
	withCredentials: true,
	xsrfCookieName: "XSRF-TOKEN",
	xsrfHeaderName: "X-XSRF-TOKEN",
	headers: { Accept: "application/json", "Cache-Control": "no-store" },
	responseType: "text",
	validateStatus: () => true,
});

export class ApiError extends Error {
	constructor(status, message, errors = {}) {
		super(message);
		this.status = status;
		this.errors = errors;
	}
}

const messages = {
	401: "Your session has expired. Sign in again.",
	403: "This account does not have active administrator access.",
	404: "The requested record could not be found.",
	409: "The requested change conflicts with the current record state.",
	419: "Your session needs to be refreshed. Please try again.",
	429: "Too many attempts. Please try again later.",
	502: "The AI service could not complete the request.",
	503: "The AI service is unavailable.",
};

export async function request(path, { method = "GET", body, signal } = {}) {
	// Run through the same-origin Laravel proxy and reject authority overrides.
	if (!path.startsWith("/") || /^\/\s*[/\\]/.test(path) || /[\r\n\t]/.test(path)) {
		throw new Error("Expected a same-origin API path.");
	}

	const multipart = body instanceof FormData;
	let response;
	try {
		response = await client.request({
			url: path,
			method,
			signal,
			withXSRFToken: method.toUpperCase() === "GET" ? false : undefined,
			headers: { "Content-Type": body === undefined || multipart ? null : "application/json" },
			data: multipart ? body : body === undefined ? undefined : JSON.stringify(body),
		});
	} catch (error) {
		if (axios.isCancel(error)) throw new DOMException("The request was cancelled.", "AbortError");
		const timedOut = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
		const message = timedOut
			? "The request timed out. Please try again."
			: "The server could not be reached. Please try again.";
		// eslint-disable-next-line preserve-caught-error -- Axios errors can retain passwords and XSRF headers.
		throw new Error(message);
	}

	if (response.status === 204) return null;
	const json = response.headers.get("content-type")?.includes("application/json");
	const data = json ? JSON.parse(response.data) : null;
	if (response.status < 200 || response.status >= 300) {
		const retryAfter = response.headers.get("retry-after");
		const retryAt =
			retryAfter && (/^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter));
		const wait = Number.isFinite(retryAt) ? Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)) : 0;
		if (response.status === 429 && wait > 0) {
			const error = new ApiError(429, "Too many attempts. Try again in " + wait + " seconds.");
			error.retryAt = retryAt;
			throw error;
		}
		throw new ApiError(
			response.status,
			messages[response.status] ||
				(response.status === 422 ? "Check the highlighted fields." : "The request could not be completed."),
			data?.errors,
		);
	}
	if (!json) throw new Error("The server returned an unexpected response.");
	return data;
}

export async function postWithCsrf(path, body, initialize = false) {
	if (initialize) await request("/sanctum/csrf-cookie");
	try {
		return await request(path, { method: "POST", body });
	} catch (error) {
		if (error.status !== 419) throw error;
		await request("/sanctum/csrf-cookie");
		return request(path, { method: "POST", body });
	}
}
