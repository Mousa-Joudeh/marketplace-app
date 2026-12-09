const storageKey = "capture:customer:language:v1";
const defaultLanguage = "en";

function isSupportedLanguage(language) {
	return language === defaultLanguage || language === "ar";
}

export function readLanguagePreference() {
	try {
		const language = localStorage.getItem(storageKey);
		return isSupportedLanguage(language) ? language : defaultLanguage;
	} catch {
		return defaultLanguage;
	}
}

export function writeLanguagePreference(language) {
	if (!isSupportedLanguage(language)) {
		return false;
	}

	try {
		localStorage.setItem(storageKey, language);
		return true;
	} catch {
		return false;
	}
}
