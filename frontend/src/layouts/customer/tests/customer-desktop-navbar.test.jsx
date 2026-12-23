import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { customerRoutes } from "../../../app/router/customer-routes.jsx";
import { changeCustomerLanguage } from "../../../lib/i18n/i18n.js";

afterEach(() => changeCustomerLanguage("en"));

async function renderCustomerRoute(path) {
	const router = createMemoryRouter([customerRoutes], { initialEntries: [path] });
	try {
		await vi.waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 8000 });
		const stream = await renderToReadableStream(createElement(RouterProvider, { router }));
		await stream.allReady;
		return new Response(stream).text();
	} finally {
		router.dispose();
	}
}

it("renders the brand and mounted links with unavailable controls disabled", async () => {
	const markup = await renderCustomerRoute("/");
	expect(markup).toMatch(/<nav\b[^>]*aria-label="Main"/);
	expect(markup).toContain('alt="Capture"');
	expect(markup).toContain('href="/"');
	expect(markup).toContain('href="/auth/login"');
	const nav = markup.match(/<nav\b[^]*?<\/nav>/)?.[0] ?? "";
	expect(nav).toContain('href="/creatives"');
	expect(nav).toContain('href="/companies"');
	expect(nav).toContain('aria-haspopup="menu"');
	expect(nav).toContain('href="/auth/login?signup=1"');
	expect(markup).toContain('aria-label="Switch to Arabic"');
	expect(markup).toContain('aria-label="Switch to light mode"');
	expect(markup).toContain('href="/explore"');
	expect(markup).not.toMatch(/href="\/(search|register)"/);
});

it("localizes navigation and announces the English switch in Arabic", async () => {
	await changeCustomerLanguage("ar");
	const markup = await renderCustomerRoute("/");
	expect(markup).toMatch(/<nav\b[^>]*aria-label="الرئيسية"/);
	expect(markup).toContain("استكشف");
	expect(markup).toContain('aria-label="التبديل إلى الإنجليزية"');
	expect(markup).toMatch(/lang="ar" data-current="true">AR/);
});

it.each(["/auth/login", "/auth/reset-password"])("excludes public navigation from %s", async (path) => {
	const markup = await renderCustomerRoute(path);
	expect(markup).not.toContain("<nav");
	expect(markup.match(/<main(?:\s|>)/g)).toHaveLength(1);
});
