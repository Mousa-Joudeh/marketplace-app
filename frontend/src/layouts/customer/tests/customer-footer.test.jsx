import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { customerRoutes } from "../../../app/router/customer-routes.jsx";
import { changeCustomerLanguage } from "../../../lib/i18n/i18n.js";

afterEach(() => changeCustomerLanguage("en"));

async function renderRoute(path) {
	const router = createMemoryRouter([customerRoutes], { initialEntries: [path] });
	try {
		await vi.waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 8000 });
		const stream = await renderToReadableStream(createElement(RouterProvider, { router }));
		await stream.allReady;
		return await new Response(stream).text();
	} finally {
		router.dispose();
	}
}

it("renders the public footer after main with only supported destinations", async () => {
	const markup = await renderRoute("/");
	expect(markup).toMatch(/<\/main><footer/);
	const footer = markup.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] ?? "";
	expect(footer.match(/href="\/provider\/register"/g)).toHaveLength(2);
	expect(footer).toContain('href="/explore"');
	expect(footer).toContain('href="/creatives"');
	expect(footer).toContain('href="/companies"');
	for (const path of ["/spaces", "/services", "/packages"]) expect(footer).toContain('href="' + path + '"');
	expect(footer).not.toContain('aria-disabled="true"');
	for (const path of ["/about", "/how-it-works", "/help", "/terms", "/privacy"])
		expect(footer).toContain('href="' + path + '"');
	expect(footer).not.toContain('href="#"');
	expect(footer).toContain('alt="Capture"');
	expect(footer).toContain("Back to top");
});

it("localizes the footer and keeps it out of Customer authentication pages", async () => {
	await changeCustomerLanguage("ar");
	expect(await renderRoute("/")).toContain("عمّان، الأردن");
	expect(await renderRoute("/auth/login")).not.toContain("<footer");
});
it.each(["/terms", "/privacy"])("labels %s as a demo draft in both languages", async (path) => {
	expect(await renderRoute(path)).toContain("Demo draft only");
	await changeCustomerLanguage("ar");
	expect(await renderRoute(path)).toContain("لم تُعتمد قانونياً للإطلاق التجاري");
});
