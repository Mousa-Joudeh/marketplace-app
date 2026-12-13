import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { CustomerLocaleProvider } from "../../../app/providers/customer-locale-provider.jsx";
import { CustomerMobileNavbar } from "../customer-mobile-navbar.jsx";
import { customerRoutes } from "../../../app/router/customer-routes.jsx";
import { changeCustomerLanguage } from "../../../lib/i18n/i18n.js";

afterEach(() => changeCustomerLanguage("en"));

async function renderRoute(path, routes = [customerRoutes]) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	try {
		await vi.waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 8000 });
		const stream = await renderToReadableStream(createElement(RouterProvider, { router }));
		await stream.allReady;
		return new Response(stream).text();
	} finally {
		router.dispose();
	}
}

function renderMobileNavbar(theme = "dark") {
	return renderRoute("/", [
		{
			path: "/",
			element: createElement(
				CustomerLocaleProvider,
				null,
				createElement(CustomerMobileNavbar, { theme, onToggleTheme: () => {} }),
			),
		},
	]);
}

it("renders a closed mobile menu trigger with an enabled Search trigger", async () => {
	const markup = await renderMobileNavbar();
	expect(markup).toMatch(
		/aria-label="Open menu"[^>]*aria-haspopup="dialog"|aria-haspopup="dialog"[^>]*aria-label="Open menu"/,
	);
	expect(markup).toMatch(/<button[^>]*data-customer-search-trigger[^>]*aria-label="Search"/);
	expect(markup).not.toContain('role="dialog"');
	expect(markup).toContain('aria-label="Switch to light mode"');
	expect(await renderMobileNavbar("light")).toContain('aria-label="Switch to dark mode"');
});

it("localizes the mobile menu trigger", async () => {
	await changeCustomerLanguage("ar");
	expect(await renderMobileNavbar()).toContain('aria-label="فتح القائمة"');
});

it.each(["/auth/login", "/auth/reset-password"])("keeps the mobile menu outside %s", async (path) => {
	expect(await renderRoute(path)).not.toContain('aria-label="Open menu"');
});
