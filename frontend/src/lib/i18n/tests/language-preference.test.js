import { afterEach, expect, it, vi } from "vitest";
import { readLanguagePreference, writeLanguagePreference } from "../language-preference.js";

const storageKey = "capture:customer:language:v1";

afterEach(() => vi.unstubAllGlobals());

it.each([null, "", "fr", "EN", "ar-JO"])("defaults to English for stored value %j", (value) => {
	const getItem = vi.fn(() => value);
	vi.stubGlobal("localStorage", { getItem });

	expect(readLanguagePreference()).toBe("en");
	expect(getItem).toHaveBeenCalledWith(storageKey);
});

it.each(["en", "ar"])("persists and reads %s using the Customer storage key", (language) => {
	const data = new Map();
	const setItem = vi.fn((key, value) => data.set(key, value));
	vi.stubGlobal("localStorage", {
		getItem: (key) => data.get(key) ?? null,
		setItem,
	});

	expect(writeLanguagePreference(language)).toBe(true);
	expect(setItem).toHaveBeenCalledWith(storageKey, language);
	expect(readLanguagePreference()).toBe(language);
});

it.each(["fr", "", "EN", "ar-JO", null, undefined, 1])("rejects unsupported preference %j", (value) => {
	const setItem = vi.fn();
	vi.stubGlobal("localStorage", { setItem });

	expect(writeLanguagePreference(value)).toBe(false);
	expect(setItem).not.toHaveBeenCalled();
});

it("handles unavailable localStorage", () => {
	vi.stubGlobal("localStorage", undefined);

	expect(readLanguagePreference()).toBe("en");
	expect(writeLanguagePreference("ar")).toBe(false);
});

it("handles exceptions when accessing localStorage", () => {
	vi.stubGlobal("localStorage", undefined);
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		get() {
			throw new Error("Storage access denied");
		},
	});

	expect(readLanguagePreference()).toBe("en");
	expect(writeLanguagePreference("ar")).toBe(false);
});

it("handles exceptions when reading and writing preferences", () => {
	vi.stubGlobal("localStorage", {
		getItem() {
			throw new Error("Storage read failed");
		},
		setItem() {
			throw new Error("Storage write failed");
		},
	});

	expect(readLanguagePreference()).toBe("en");
	expect(writeLanguagePreference("ar")).toBe(false);
});
