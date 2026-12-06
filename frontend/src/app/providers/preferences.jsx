import { createContext, useCallback, useContext, useLayoutEffect, useState, useSyncExternalStore } from "react";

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

function readPreferences(key) {
	try {
		const stored = JSON.parse(localStorage.getItem(key)) ?? {};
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
	const [appearance, setAppearance] = useState(() => ({ key: storageKey, preferences: readPreferences(storageKey) }));
	const { key: activeKey, preferences } = appearance;
	const activateScope = useCallback((key) => {
		const scopedPreferences = readPreferences(key);
		setAppearance((current) => ({
			key,
			preferences: scopedPreferences,
			adminPreferences: current.key === storageKey ? current.preferences : current.adminPreferences,
		}));
		return () => {
			setAppearance((current) =>
				current.key === key ? { key: storageKey, preferences: current.adminPreferences } : current,
			);
		};
	}, []);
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
		setAppearance((current) => ({ ...current, preferences: next }));
		try {
			localStorage.setItem(activeKey, JSON.stringify(next));
		} catch {
			// Preferences still apply for this session if storage is unavailable.
		}
	}

	return (
		<Preferences.Provider value={{ preferences, update, motionReduced, activeKey, activateScope }}>
			{children}
		</Preferences.Provider>
	);
}

export function usePreferences() {
	return useContext(Preferences);
}
