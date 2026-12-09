export function getDocumentDirection(language) {
	return language === "ar" ? { lang: "ar", dir: "rtl" } : { lang: "en", dir: "ltr" };
}

export function applyDocumentDirection(language) {
	const root = globalThis.document?.documentElement;
	if (!root) {
		return;
	}

	const attributes = Object.entries(getDocumentDirection(language));
	const previous = attributes.map(([name]) => [name, root.getAttribute(name)]);

	for (const [name, value] of attributes) {
		root.setAttribute(name, value);
	}

	return () => {
		for (const [name, value] of previous) {
			if (value === null) {
				root.removeAttribute(name);
			} else {
				root.setAttribute(name, value);
			}
		}
	};
}
