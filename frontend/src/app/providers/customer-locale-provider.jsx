import { DirectionProvider } from "@base-ui/react/direction-provider";
import { createElement, useLayoutEffect, useSyncExternalStore } from "react";
import { I18nextProvider } from "react-i18next";
import { applyDocumentDirection, getDocumentDirection } from "../../lib/i18n/document-direction.js";
import { i18n, i18nReady } from "../../lib/i18n/i18n.js";

let initializationStatus = "loading";
const initialization = i18nReady.then((ready) => {
	initializationStatus = ready ? "ready" : "failed";
});

function getInitializationStatus() {
	return initializationStatus;
}

function subscribeToInitialization(onChange) {
	let active = true;
	initialization.then(() => {
		if (active) {
			onChange();
		}
	});
	return () => {
		active = false;
	};
}

function subscribeToLanguage(onChange) {
	i18n.on("languageChanged", onChange);
	return () => i18n.off("languageChanged", onChange);
}

function getLanguage() {
	return i18n.language;
}

function ReadyCustomerLocale({ children }) {
	const language = useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage);
	const { dir } = getDocumentDirection(language);

	useLayoutEffect(() => applyDocumentDirection(language), [language]);

	return createElement(I18nextProvider, { i18n }, createElement(DirectionProvider, { direction: dir }, children));
}

export function CustomerLocaleProvider({ children }) {
	const status = useSyncExternalStore(subscribeToInitialization, getInitializationStatus, getInitializationStatus);

	if (status === "loading") {
		return createElement("p", { role: "status", lang: "en", dir: "ltr" }, "Loading customer language settings…");
	}

	if (status === "failed") {
		return createElement(
			"p",
			{ role: "alert", lang: "en", dir: "ltr" },
			"Customer language settings could not be loaded.",
		);
	}

	return createElement(ReadyCustomerLocale, null, children);
}
