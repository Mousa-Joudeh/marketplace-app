import { useEffect, useState, useSyncExternalStore } from "react";

export const TRANSITION_MS = 500;
export const CYCLE_MS = 1750;
const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeMotion(callback) {
	const media = window.matchMedia(motionQuery);
	media.addEventListener("change", callback);
	return () => media.removeEventListener("change", callback);
}

function motionSnapshot() {
	return window.matchMedia(motionQuery).matches;
}

function subscribeVisibility(callback) {
	document.addEventListener("visibilitychange", callback);
	return () => document.removeEventListener("visibilitychange", callback);
}

function visibilitySnapshot() {
	return !document.hidden;
}

export function useCompanyPlayback(section, count) {
	const reduced = useSyncExternalStore(subscribeMotion, motionSnapshot);
	const visible = useSyncExternalStore(subscribeVisibility, visibilitySnapshot);
	const [active, select] = useState(0);
	const [inView, setInView] = useState(false);
	const [paused, setPaused] = useState(false);
	const [hovered, setHovered] = useState(null);
	const [focused, setFocused] = useState(false);
	const [touching, setTouching] = useState(false);

	useEffect(() => {
		const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.3 });
		observer.observe(section.current);
		return () => observer.disconnect();
	}, [section]);

	useEffect(() => {
		if (count < 2 || reduced || !visible || !inView || paused || hovered === active || focused || touching) return;
		const timer = window.setTimeout(() => select((active + 1) % count), CYCLE_MS);
		return () => window.clearTimeout(timer);
	}, [active, count, focused, hovered, inView, paused, reduced, touching, visible]);

	return { active, select, reduced, paused, setPaused, setHovered, setFocused, setTouching };
}
