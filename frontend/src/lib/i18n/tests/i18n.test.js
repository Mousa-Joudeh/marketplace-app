import globalI18n from "i18next";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { getI18n, useTranslation } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const storageKey = "capture:customer:language:v1";

beforeEach(() => vi.resetModules());
afterEach(() => {
	vi.doUnmock("i18next");
	vi.unstubAllGlobals();
});

function stubPreference(value) {
	const storage = { getItem: vi.fn(() => value), setItem: vi.fn() };
	vi.stubGlobal("localStorage", storage);
	return storage;
}

it.each([
	["en", "en", "Language"],
	["ar", "ar", "اللغة"],
	[null, "en", "Language"],
	["fr", "en", "Language"],
])("initializes preference %j as %s", async (stored, language, label) => {
	const storage = stubPreference(stored);
	const { i18n, i18nReady } = await import("../i18n.js");

	expect(await i18nReady).toBe(true);
	expect(i18n.language).toBe(language);
	expect(i18n.t("languageSelector.label")).toBe(label);
	expect(storage.getItem).toHaveBeenCalledWith(storageKey);
	expect(storage.setItem).not.toHaveBeenCalled();
});

it("falls back to English for a missing Arabic key", async () => {
	stubPreference("ar");
	const { i18n, i18nReady } = await import("../i18n.js");
	await i18nReady;

	i18n.addResource("en", "common", "fallbackTest", "English fallback");
	expect(i18n.t("fallbackTest")).toBe("English fallback");
});

it("isolates language changes and persists them in request order", async () => {
	const storage = stubPreference(null);
	const originalLanguage = globalI18n.language;
	const originalReactInstance = getI18n();
	const { i18n, changeCustomerLanguage } = await import("../i18n.js");

	expect(await changeCustomerLanguage("fr")).toBe(false);
	expect(await Promise.all([changeCustomerLanguage("ar"), changeCustomerLanguage("en")])).toEqual([true, true]);

	expect(storage.setItem.mock.calls).toEqual([
		[storageKey, "ar"],
		[storageKey, "en"],
	]);
	expect(i18n.language).toBe("en");
	expect(i18n).not.toBe(globalI18n);
	expect(globalI18n.language).toBe(originalLanguage);
	expect(getI18n()).toBe(originalReactInstance);
});

it("keeps a successful language change active when persistence fails", async () => {
	const storage = stubPreference("en");
	storage.setItem.mockImplementation(() => {
		throw new Error("Storage unavailable");
	});
	const { i18n, changeCustomerLanguage } = await import("../i18n.js");

	expect(await changeCustomerLanguage("ar")).toBe(true);
	expect(i18n.t("languageSelector.label")).toBe("اللغة");
});

it("renders through the scoped provider and escapes interpolated React text once", async () => {
	stubPreference("ar");
	const { i18n, i18nReady } = await import("../i18n.js");
	const { CustomerLocaleProvider } = await import("../../../app/providers/customer-locale-provider.jsx");
	await i18nReady;
	i18n.addResource("ar", "common", "messageTest", "{{value}}");

	function TranslatedChild() {
		const { t } = useTranslation();
		return createElement("p", null, t("languageSelector.label") + " " + t("messageTest", { value: "<b>" }));
	}

	const stream = await renderToReadableStream(
		createElement(CustomerLocaleProvider, null, createElement(TranslatedChild)),
	);
	await stream.allReady;
	expect(await new Response(stream).text()).toContain("<p>اللغة &lt;b&gt;</p>");
});

it("blocks translated children while initializing and after initialization fails", async () => {
	const storage = stubPreference(null);
	let finishInitialization;
	vi.doMock("i18next", () => ({
		createInstance: () => ({
			init(_options, callback) {
				finishInitialization = callback;
			},
		}),
	}));
	const { i18nReady, changeCustomerLanguage } = await import("../i18n.js");
	const { CustomerLocaleProvider } = await import("../../../app/providers/customer-locale-provider.jsx");
	const child = vi.fn(() => "Translated child");
	const stream = await renderToReadableStream(createElement(CustomerLocaleProvider, null, createElement(child)));

	try {
		expect(child).not.toHaveBeenCalled();
	} finally {
		finishInitialization(new Error("Initialization failed"));
	}
	await stream.allReady;
	expect(await new Response(stream).text()).not.toContain("Translated child");
	expect(await i18nReady).toBe(false);
	expect(await changeCustomerLanguage("ar")).toBe(false);
	expect(storage.setItem).not.toHaveBeenCalled();
});
