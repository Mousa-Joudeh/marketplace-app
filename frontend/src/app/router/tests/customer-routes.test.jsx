import { createMemoryRouter, matchRoutes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../../services/api/client.js";
import { customerRoutes } from "../customer-routes.jsx";

vi.mock("../../../services/api/client.js", () => ({ request: vi.fn() }));

afterEach(() => vi.resetAllMocks());

const routes = [customerRoutes];

it.each(["spaces", "services", "packages"])("matches a public %s detail", (kind) => {
	expect(matchRoutes(routes, "/" + kind + "/studio-a")?.at(-1).params.slug).toBe("studio-a");
	expect(matchRoutes(routes, "/" + kind + "/studio-a/edit")).toBeNull();
});
const activeCustomer = { id: 42, role: "customer", status: "active", email: "customer@example.test" };

it.each([
	"/",
	"/auth/login",
	"/auth/reset-password",
	"/account",
	"/account/bookings",
	"/account/bookings/42",
	"/explore",
	"/favorites",
	"/spaces",
	"/services",
	"/packages",
	"/creatives",
	"/companies",
])("matches %s inside the Customer scope", (path) => {
	expect(matchRoutes(routes, path)?.[0].route.id).toBe("customer");
});

it.each(["/admin", "/provider", "/email/verify/1/hash", "/ai", "/account/bookings/42/unknown", "/unrecognized"])(
	"leaves %s outside the mounted Customer routes",
	(path) => {
		expect(matchRoutes(routes, path)).toBeNull();
	},
);

async function startAt(path) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	try {
		await vi.waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 8000 });
		return router;
	} catch (error) {
		router.dispose();
		throw error;
	}
}

function accessDecision(router) {
	const account = router.state.matches.find(({ route }) => route.path === "/account");
	return router.state.loaderData[account.route.id];
}

it("keeps access pending, retains only the decision, and verifies again on reentry", async () => {
	let verify;
	request.mockImplementationOnce(() => new Promise((resolve) => (verify = resolve)));
	const router = createMemoryRouter(routes, { initialEntries: ["/account"] });
	try {
		expect(router.state.initialized).toBe(false);
		expect(router.state.loaderData).toEqual({});
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
		verify(activeCustomer);
		await vi.waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 8000 });
		expect(accessDecision(router)).toEqual({ access: "allowed" });
		expect(request).toHaveBeenCalledWith("/api/user", { signal: expect.any(AbortSignal) });

		await router.navigate("/");
		request.mockResolvedValueOnce({ ...activeCustomer, id: 43, role: "provider" });
		await router.navigate("/account");
		expect(accessDecision(router)).toEqual({ access: "denied" });
		expect(request).toHaveBeenCalledTimes(2);
	} finally {
		router.dispose();
	}
});

it("replaces unauthorized entry with a fixed login path without carrying untrusted input", async () => {
	request.mockRejectedValueOnce(Object.assign(new Error("Unauthorized"), { status: 401 }));
	const router = await startAt("/account?returnTo=https://other.test#unsafe");
	try {
		expect(router.state.location).toMatchObject({ pathname: "/auth/login", search: "", hash: "" });
		expect(router.state.historyAction).toBe("REPLACE");
	} finally {
		router.dispose();
	}
});

it.each([
	[{ ...activeCustomer, role: "admin" }, "denied"],
	[{ ...activeCustomer, status: "suspended" }, "denied"],
	[{ ...activeCustomer, id: null }, "unavailable"],
	[null, "unavailable"],
])("fails closed on a disallowed or incomplete identity", async (identity, access) => {
	request.mockResolvedValueOnce(identity);
	const router = await startAt("/account");
	try {
		expect(accessDecision(router)).toEqual({ access });
	} finally {
		router.dispose();
	}
});

it.each([
	[403, "denied"],
	[503, "unavailable"],
	[undefined, "unavailable"],
])("separates denied access from request failure for status %s", async (status, access) => {
	request.mockRejectedValueOnce(Object.assign(new Error("Request failed"), { status }));
	const router = await startAt("/account");
	try {
		expect(accessDecision(router)).toEqual({ access });
		if (access === "unavailable") {
			request.mockResolvedValueOnce(activeCustomer);
			await router.revalidate();
			expect(accessDecision(router)).toEqual({ access: "allowed" });
		}
	} finally {
		router.dispose();
	}
});
