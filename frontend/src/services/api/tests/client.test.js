import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, postWithCsrf, request } from "../client.js";

const { adapter } = vi.hoisted(() => ({ adapter: vi.fn() }));

vi.mock("axios", async (importOriginal) => {
	const { default: axios } = await importOriginal();
	return {
		default: {
			create: (config) => axios.create({ ...config, adapter }),
			isCancel: axios.isCancel,
		},
	};
});

function json(status, data, headers = {}) {
	return {
		status,
		data: JSON.stringify(data),
		headers: { "content-type": "application/json", ...headers },
	};
}

beforeEach(() => {
	adapter.mockReset();
});

describe("shared Laravel API client", () => {
	it("preserves JSON negotiation, session credentials, and cancellation", async () => {
		const { signal } = new AbortController();
		adapter.mockResolvedValueOnce(json(200, { id: 7 }));

		await expect(request("/api/admin/me", { signal })).resolves.toEqual({ id: 7 });
		const [config] = adapter.mock.calls[0];
		expect(config).toMatchObject({
			url: "/api/admin/me",
			method: "get",
			signal,
			withCredentials: true,
			withXSRFToken: false,
			timeout: 60_000,
			headers: { Accept: "application/json", "Cache-Control": "no-store" },
		});
	});

	it.each(["https://external.example.test/login", "//external.example.test/login", "/\\external.example.test"])(
		"rejects an untrusted destination %s",
		async (path) => {
			await expect(request(path)).rejects.toThrow("Expected a same-origin API path.");
			expect(adapter).not.toHaveBeenCalled();
		},
	);

	it("preserves validation errors without exposing the raw response message", async () => {
		const errors = { email: ["Enter a valid email."] };
		adapter.mockResolvedValueOnce(json(422, { message: "Internal detail", errors }));

		const error = await request("/login", { method: "POST", body: {} }).catch((failure) => failure);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({ status: 422, message: "Check the highlighted fields.", errors });
	});

	it("preserves retry timing for throttled requests", async () => {
		const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
		adapter.mockResolvedValueOnce(json(429, {}, { "retry-after": "5" }));

		try {
			await expect(request("/api/admin/me")).rejects.toMatchObject({
				status: 429,
				retryAt: 15_000,
				message: "Too many attempts. Try again in 5 seconds.",
			});
		} finally {
			now.mockRestore();
		}
	});

	it("initializes CSRF and retries an expired token once with the original JSON body", async () => {
		const empty = { status: 204, headers: {} };
		const body = { remember: true };
		adapter
			.mockResolvedValueOnce(empty)
			.mockResolvedValueOnce(json(419, {}))
			.mockResolvedValueOnce(empty)
			.mockResolvedValueOnce(json(419, {}));

		await expect(postWithCsrf("/login", body, true)).rejects.toMatchObject({ status: 419 });
		expect(adapter.mock.calls.map(([config]) => [config.method, config.url, config.data])).toEqual([
			["get", "/sanctum/csrf-cookie", undefined],
			["post", "/login", JSON.stringify(body)],
			["get", "/sanctum/csrf-cookie", undefined],
			["post", "/login", JSON.stringify(body)],
		]);
		const [post] = adapter.mock.calls[1];
		expect(post.headers.get("Content-Type")).toBe("application/json");
		expect(post.withXSRFToken).toBeUndefined();
	});

	it("returns null for an empty success response", async () => {
		adapter.mockResolvedValueOnce({ status: 204, headers: {} });

		await expect(postWithCsrf("/logout")).resolves.toBeNull();
	});

	it("rejects an unexpected HTML success response", async () => {
		adapter.mockResolvedValueOnce({ status: 200, headers: { "content-type": "text/html" }, data: "<html>" });

		await expect(request("/api/admin/me")).rejects.toThrow("The server returned an unexpected response.");
	});

	it("preserves the AbortError contract without sending an already cancelled request", async () => {
		const controller = new AbortController();
		controller.abort();

		await expect(request("/api/admin/me", { signal: controller.signal })).rejects.toMatchObject({
			name: "AbortError",
		});
		expect(adapter).not.toHaveBeenCalled();
	});

	it("reports timeouts without exposing Axios request details", async () => {
		adapter.mockRejectedValueOnce({ code: "ECONNABORTED", config: { data: "private" } });

		const error = await request("/api/admin/me").catch((failure) => failure);
		expect(error.message).toBe("The request timed out. Please try again.");
		expect(error).not.toHaveProperty("config");
	});
});
it("passes multipart bodies without JSON encoding or a fixed boundary", async () => {
	const body = new FormData();
	body.set("body", "test");
	adapter.mockResolvedValueOnce(json(201, { data: { id: 1 } }));
	await postWithCsrf("/api/customer/bookings/1/messages", body);
	const config = adapter.mock.calls[0][0];
	expect(config.data).toBe(body);
	expect(config.headers.get("Content-Type")).toBeNull();
});
