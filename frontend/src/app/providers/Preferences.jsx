import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from "react";

const storageKey = "marketplace-admin:appearance";
export const sidebarModes = { expanded: "Expanded", hidden: "Collapsed", icons: "Icon only" };
const defaults = { theme: "system", sidebar: "expanded", compact: false, contrast: false, reduceMotion: false };
const Preferences = createContext(null);
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(listener) {
	const media = window.matchMedia(reducedMotionQuery);
	media.addEventListener("change", listener);
	return () => media.removeEventListener("change", listener);
}

function systemPrefersReducedMotion() {
	return window.matchMedia(reducedMotionQuery).matches;
}

function readPreferences() {
	try {
		const stored = JSON.parse(localStorage.getItem(storageKey)) ?? {};
		return {
			theme: ["light", "dark"].includes(stored.theme) ? stored.theme : "system",
			compact: stored.compact === true,
			sidebar: Object.hasOwn(sidebarModes, stored.sidebar) ? stored.sidebar : defaults.sidebar,
			contrast: stored.contrast === true,
			reduceMotion: stored.reduceMotion === true,
		};
	} catch {
		return defaults;
	}
}

export function PreferencesProvider({ children }) {
	const [preferences, setPreferences] = useState(readPreferences);
	const systemReducesMotion = useSyncExternalStore(subscribeToReducedMotion, systemPrefersReducedMotion, () => true);
	const motionReduced = systemReducesMotion || preferences.reduceMotion;

	useLayoutEffect(() => {
		const system = window.matchMedia("(prefers-color-scheme: dark)");
		const root = document.documentElement;
		function apply() {
			const dark = preferences.theme === "dark" || (preferences.theme === "system" && system.matches);
			root.classList.toggle("dark", dark);
			root.style.colorScheme = dark ? "dark" : "light";
			root.classList.toggle("compact", preferences.compact);
			root.classList.toggle("high-contrast", preferences.contrast);
			root.classList.toggle("reduce-motion", motionReduced);
		}
		apply();
		system.addEventListener("change", apply);
		return () => system.removeEventListener("change", apply);
	}, [preferences, motionReduced]);

	function update(key, value) {
		const next = { ...preferences, [key]: value };
		setPreferences(next);
		try {
			localStorage.setItem(storageKey, JSON.stringify(next));
		} catch {
			// Preferences still apply for this session if storage is unavailable.
		}
	}

	return <Preferences.Provider value={{ preferences, update, motionReduced }}>{children}</Preferences.Provider>;
}

export function usePreferences() {
	return useContext(Preferences);
}
