import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomerLocaleProvider } from "../../../../../app/providers/customer-locale-provider.jsx";
import { i18nReady } from "../../../../../lib/i18n/i18n.js";
import { CustomerSpaces } from "../customer-spaces.jsx";
import { spaceRooms, spaceSearchEntry } from "../space-room-data.js";

it("renders the original four panels with only Daylight expanded initially", async () => {
	await i18nReady;
	const stream = await renderToReadableStream(
		createElement(CustomerLocaleProvider, null, createElement(CustomerSpaces)),
	);
	await stream.allReady;
	const html = await new Response(stream).text();
	expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
	expect(html.match(/aria-expanded="false"/g)).toHaveLength(3);
	expect(html).toMatch(/aria-label="Daylight rooms" aria-expanded="true"/);
	expect(html).toContain("Explore spaces");
	expect(html).not.toContain("<a ");
});

it("uses the approved room order and maps editorial terms to the public Spaces search", () => {
	expect(spaceRooms.map((room) => room.id)).toEqual(["daylight", "cyclorama", "podcast", "tabletop"]);
	expect(spaceSearchEntry("daylight")).toEqual({ query: "daylight", category: "spaces" });
});
