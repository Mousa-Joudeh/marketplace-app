import { useDirection } from "@base-ui/react/direction-provider";
import { createElement, Suspense, use } from "react";
import { renderToReadableStream, renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyDocumentDirection, getDocumentDirection } from "../document-direction.js";

beforeEach(() => vi.resetModules());

afterEach(() => {
	vi.doUnmock("../i18n.js");
	vi.unstubAllGlobals();
});

function stubDocument(initialAttributes) {
	const attributes = new Map(initialAttributes);
	vi.stubGlobal("document", {
		documentElement: {
			getAttribute: (name) => attributes.get(name) ?? null,
			setAttribute: (name, value) => attributes.set(name, value),
			removeAttribute: (name) => attributes.delete(name),
		},
	});
	return attributes;
}

it.each([
	["en", "en", "ltr"],
	["ar", "ar", "rtl"],
	[undefined, "en", "ltr"],
])("maps language %s and synchronizes document attributes", (language, lang, dir) => {
	const attributes = stubDocument();
	const restore = applyDocumentDirection(language);

	expect(getDocumentDirection(language)).toEqual({ lang, dir });
	expect(Object.fromEntries(attributes)).toEqual({ lang, dir });

	restore();
	expect(Object.fromEntries(attributes)).toEqual({});
});

it("restores the original attributes across repeated setup and cleanup", () => {
	const attributes = stubDocument([
		["lang", "fr"],
		["dir", ""],
	]);
	for (const language of ["ar", "ar", "en"]) {
		const restore = applyDocumentDirection(language);
		expect(Object.fromEntries(attributes)).toEqual(getDocumentDirection(language));

		restore();
		expect(Object.fromEntries(attributes)).toEqual({ lang: "fr", dir: "" });
	}
});

it.each([undefined, { documentElement: null }])("handles an unavailable document root", (value) => {
	vi.stubGlobal("document", value);

	expect(applyDocumentDirection("ar")).toBeUndefined();
});

it("passes the active Customer direction to Base UI in the ready provider", async () => {
	vi.stubGlobal("localStorage", { getItem: () => "ar" });
	const { CustomerLocaleProvider } = await import("../../../app/providers/customer-locale-provider.jsx");
	const { i18nReady } = await import("../i18n.js");
	await i18nReady;

	function DirectionChild() {
		return createElement("span", null, useDirection());
	}

	const stream = await renderToReadableStream(
		createElement(CustomerLocaleProvider, null, createElement(DirectionChild)),
	);
	await stream.allReady;
	expect(await new Response(stream).text()).toContain("<span>rtl</span>");
});

it("renders accessible loading and failure messages without rendering translated children", async () => {
	let finishInitialization;
	const i18nReady = new Promise((resolve) => {
		finishInitialization = resolve;
	});
	vi.doMock("../i18n.js", () => ({ i18nReady }));
	const { CustomerLocaleProvider } = await import("../../../app/providers/customer-locale-provider.jsx");
	const child = vi.fn(() => "Translated child");
	const tree = createElement(CustomerLocaleProvider, null, createElement(child));
	const loadingMarkup = renderToString(tree);
	expect(loadingMarkup).toContain('role="status"');
	expect(loadingMarkup).toContain("Loading customer language settings");
	expect(child).not.toHaveBeenCalled();

	finishInitialization(false);
	const stream = await renderToReadableStream(tree);
	await stream.allReady;
	const failureMarkup = await new Response(stream).text();
	expect(failureMarkup).toContain('role="alert"');
	expect(failureMarkup).toContain("Customer language settings could not be loaded.");
	expect(child).not.toHaveBeenCalled();
});

it("lets the caller handle descendant suspension after locale initialization", async () => {
	const { CustomerLocaleProvider } = await import("../../../app/providers/customer-locale-provider.jsx");
	const { i18nReady } = await import("../i18n.js");
	await i18nReady;

	const readyStream = await renderToReadableStream(createElement(CustomerLocaleProvider, null, "Ready"));
	await readyStream.allReady;
	expect(await new Response(readyStream).text()).toContain("Ready");

	const pending = new Promise(() => {});
	function PendingChild() {
		return use(pending);
	}

	const markup = renderToString(
		createElement(
			Suspense,
			{ fallback: "Loading content…" },
			createElement(CustomerLocaleProvider, null, createElement(PendingChild)),
		),
	);
	expect(markup).toContain("Loading content…");
	expect(markup).not.toContain("Loading customer language settings");
});
