import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomerLocaleProvider } from "../../../../../app/providers/customer-locale-provider.jsx";
import { i18nReady } from "../../../../../lib/i18n/i18n.js";
import { CustomerServices } from "../customer-services.jsx";
import { craftSearchEntry, serviceCrafts } from "../service-craft-data.js";

it("retains the original six crafts in order and adds Motion graphics last", () => {
	expect(serviceCrafts.map((craft) => craft.id)).toEqual([
		"photography",
		"video",
		"sound",
		"lighting",
		"editing",
		"artDirection",
		"motionGraphics",
	]);
	expect(new Set(serviceCrafts.map((craft) => craft.image)).size).toBe(7);
	expect(serviceCrafts.every((craft) => /^\d+% \d+%$/.test(craft.focalPoint))).toBe(true);
	expect(craftSearchEntry("motion graphics")).toEqual({ category: "services", query: "motion graphics" });
});

it("renders seven selectable rows with only Photography initially active", async () => {
	await i18nReady;
	const stream = await renderToReadableStream(
		createElement(CustomerLocaleProvider, null, createElement(CustomerServices)),
	);
	await stream.allReady;
	const html = await new Response(stream).text();
	expect(html).toContain("Hire the craft");
	expect(html).toContain('aria-pressed="true" aria-label="Photography"');
	expect(html.match(/aria-pressed="false"/g)).toHaveLength(6);
	expect(html).toContain('aria-label="Motion graphics"');
	expect(html).not.toContain("<a ");
});
