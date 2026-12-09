import { createInstance } from "i18next";
import arCommon from "../../locales/ar/common.json" with { type: "json" };
import enCommon from "../../locales/en/common.json" with { type: "json" };
import { readLanguagePreference, writeLanguagePreference } from "./language-preference.js";

const supportedLanguages = ["en", "ar"];

export const i18n = createInstance();

export const i18nReady = new Promise((resolve) => {
	i18n.init(
		{
			lng: readLanguagePreference(),
			fallbackLng: "en",
			supportedLngs: supportedLanguages,
			ns: ["common"],
			defaultNS: "common",
			resources: {
				en: { common: enCommon },
				ar: { common: arCommon },
			},
			// React escapes interpolated values when rendering text.
			interpolation: { escapeValue: false },
		},
		(error) => resolve(!error),
	);
}).catch(() => false);

let pendingLanguageChange = i18nReady;

// A successful switch remains active even when storage is unavailable.
export function changeCustomerLanguage(language) {
	if (!supportedLanguages.includes(language)) {
		return Promise.resolve(false);
	}

	pendingLanguageChange = pendingLanguageChange
		.then(async () => {
			if (!(await i18nReady)) {
				return false;
			}

			const changed = await new Promise((resolve) => {
				i18n.changeLanguage(language, (error) => resolve(!error));
			});

			if (changed) {
				writeLanguagePreference(language);
			}

			return changed;
		})
		.catch(() => false);

	return pendingLanguageChange;
}
