import { createElement } from "react";
import { renderToReadableStream, renderToString } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { customerRoutes } from "../../../app/router/customer-routes.jsx";
import { i18nReady } from "../../../lib/i18n/i18n.js";
import { request } from "../../../services/api/client.js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("../../../services/api/client.js", () => ({ request: vi.fn() }));
// These homepage sections subscribe directly to browser media queries. The browser covers their rendering.
vi.mock("../../../features/customer/home/creatives/creatives-discovery.jsx", () => ({
	CreativesDiscovery: () => null,
}));
vi.mock("../../../features/customer/home/companies/companies-discovery.jsx", () => ({
	CompaniesDiscovery: () => null,
}));
vi.mock("../../../features/customer/home/reviews/reviews-discovery.jsx", () => ({ ReviewsDiscovery: () => null }));
vi.mock("../../../features/customer/home/project-workspace/project-workspace.jsx", () => ({
	ProjectWorkspace: () => null,
}));
afterEach(() => vi.resetAllMocks());

function expectSingleMain(markup) {
	expect(markup.match(/<main(?:\s|>)/g)).toHaveLength(1);
	expect(markup).not.toMatch(/<aside(?:\s|>)/);
}

async function renderRoute(path, route = customerRoutes) {
	const router = createMemoryRouter([route], { initialEntries: [path] });
	try {
		await vi.waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 8000 });
		await i18nReady;
		const stream = await renderToReadableStream(
			createElement(
				QueryClientProvider,
				{ client: new QueryClient() },
				createElement(RouterProvider, { router }),
			),
		);
		await stream.allReady;
		return new Response(stream).text();
	} finally {
		router.dispose();
	}
}

it.each([
	["/", "<span>Put it</span> <span>in frame.</span>"],
	["/auth/login", "Customer sign-in"],
	["/auth/reset-password", "Reset your password"],
])("renders %s in the shared Customer main landmark", async (path, heading) => {
	const markup = await renderRoute(path);

	expectSingleMain(markup);
	expect(markup).toContain('id="customer-main" tabindex="-1"');
	expect(markup).toContain("<h1>" + heading + "</h1>");
});

it.each([
	["/spaces", "Spaces"],
	["/services", "Services"],
	["/packages", "Packages"],
])("mounts %s with the shared Customer navigation and footer", async (path, heading) => {
	const markup = await renderRoute(path);
	expect(markup.match(/<main(?:\s|>)/g)).toHaveLength(1);
	expect(markup).toContain("<h1>" + heading + "</h1>");
	expect(markup).toMatch(/<nav\b[^>]*aria-label="Main"/);
	expect(markup).toMatch(/<\/main><footer/);
	expect(markup).toContain('data-customer-theme="dark"');
	expect(markup).toContain('data-customer-surface="catalog"');
});

it.each([
	[{ id: 1, role: "customer", status: "active" }, "Customer account"],
	[{ id: 1, role: "provider", status: "active" }, "An active Customer account is required."],
	[null, "We could not verify your session."],
])("keeps the account and guard states in one main landmark", async (identity, message) => {
	request.mockResolvedValueOnce(identity);
	const markup = await renderRoute("/account");

	expectSingleMain(markup);
	expect(markup).toContain(message);
});

it("renders one main while the initial Customer route loads", () => {
	const router = createMemoryRouter([customerRoutes], { initialEntries: ["/"] });
	try {
		expect(router.state.initialized).toBe(false);
		const markup = renderToString(createElement(RouterProvider, { router }));

		expectSingleMain(markup);
		expect(markup).toContain('role="status"');
	} finally {
		router.dispose();
	}
});

it("renders a route failure inside the shared landmark", async () => {
	const [contentRoute] = customerRoutes.children;
	const failingRoute = {
		...customerRoutes,
		children: [
			{
				...contentRoute,
				children: [
					{
						index: true,
						loader() {
							throw new Error("Test route failure");
						},
					},
				],
			},
		],
	};
	const markup = await renderRoute("/", failingRoute);

	expectSingleMain(markup);
	expect(markup).toContain('id="customer-main"');
	expect(markup).toContain('role="alert"');
	expect(markup).toContain("This page could not be loaded.");
	expect(markup).not.toContain("Test route failure");
});
