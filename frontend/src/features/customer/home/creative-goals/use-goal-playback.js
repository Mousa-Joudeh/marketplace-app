import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { goalInterval, wrapGoal } from "./creative-goal-data.js";

const query = "(prefers-reduced-motion: reduce)";

function subscribe(onChange) {
	const media = window.matchMedia(query);
	const observer = new MutationObserver(onChange);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
	media.addEventListener("change", onChange);
	return () => {
		observer.disconnect();
		media.removeEventListener("change", onChange);
	};
}

function reducedMotion() {
	return window.matchMedia(query).matches || document.documentElement.classList.contains("reduce-motion");
}

export function useGoalPlayback(root, blocked) {
	const [selection, setSelection] = useState({ index: 0, run: 0 });
	const [paused, setPaused] = useState(false);
	const [visible, setVisible] = useState(false);
	const [foreground, setForeground] = useState(true);
	const reduced = useSyncExternalStore(subscribe, reducedMotion, () => false);
	const progress = useRef(null);
	const elapsed = useRef(0);
	const revision = useRef(0);
	const playing = visible && foreground && !blocked && !paused && !reduced;

	useEffect(() => {
		const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 });
		observer.observe(root.current);
		const onVisibility = () => setForeground(!document.hidden);
		onVisibility();
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
		};
	}, [root]);

	useLayoutEffect(() => {
		const bar = progress.current;
		const run = revision.current;
		bar.style.setProperty("--elapsed", elapsed.current / goalInterval);
		if (!playing) return;
		const start = performance.now() - elapsed.current;
		let frame;
		function tick(now) {
			if (revision.current !== run) return;
			elapsed.current = Math.min(goalInterval, now - start);
			bar.style.setProperty("--elapsed", elapsed.current / goalInterval);
			if (elapsed.current >= goalInterval) {
				elapsed.current = 0;
				setSelection(({ index, run }) => ({ index: wrapGoal(index + 1), run: run + 1 }));
			} else frame = requestAnimationFrame(tick);
		}
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [playing, selection.run]);

	function select(index) {
		revision.current++;
		elapsed.current = 0;
		progress.current.style.setProperty("--elapsed", 0);
		setSelection(({ run }) => ({ index: wrapGoal(index), run: run + 1 }));
	}

	return { index: selection.index, paused, reduced, progress, select, toggle: () => setPaused((value) => !value) };
}
