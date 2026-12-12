import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { examples, nextPackage } from "./production-package-data.js";

const hold = 2500;
const motionQuery = "(prefers-reduced-motion: reduce)";

function reducedMotion() {
	return matchMedia(motionQuery).matches || document.documentElement.classList.contains("reduce-motion");
}

function subscribeMotion(callback) {
	const media = matchMedia(motionQuery);
	const observer = new MutationObserver(callback);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
	media.addEventListener("change", callback);
	return () => {
		observer.disconnect();
		media.removeEventListener("change", callback);
	};
}

export function usePackagePlayback(root, blocked) {
	const [visible, setVisible] = useState(false);
	const [foreground, setForeground] = useState(true);
	const [paused, setPaused] = useState(false);
	const [selection, setSelection] = useState({ index: 0, run: 0 });
	const [scene, setScene] = useState(null);
	const [finishedRun, setFinishedRun] = useState(-1);
	const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => false);
	const images = useRef(new Map());
	const progress = useRef(null);
	const elapsed = useRef(0);
	const canAnimate = visible && foreground;
	const complete = scene?.run === selection.run && (reduced || finishedRun === selection.run);
	const playing = canAnimate && !blocked && !paused && !reduced && complete;

	useEffect(() => {
		const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 });
		observer.observe(root.current);
		const syncVisibility = () => setForeground(!document.hidden);
		syncVisibility();
		document.addEventListener("visibilitychange", syncVisibility);
		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", syncVisibility);
		};
	}, [root]);

	useEffect(() => {
		if (!canAnimate) return;
		let current = true;
		function load(url) {
			if (!images.current.has(url)) {
				const image = new Image();
				image.src = url;
				images.current.set(
					url,
					image.decode().then(
						() => url,
						() => null,
					),
				);
			}
			return images.current.get(url);
		}
		function prepare(index, finalOnly) {
			const example = examples[index];
			return Promise.all([load(example.final), ...(!finalOnly ? example.layers.map(load) : [])]);
		}
		prepare(selection.index, reduced).then(([final, ...layers]) => {
			if (!current) return;
			setScene((previous) =>
				previous?.run === selection.run && (reduced || previous.layers.length === 3)
					? previous
					: { ...selection, final, layers, backdrop: previous?.final },
			);
			if (!reduced && !paused) void prepare(nextPackage(selection.index), false);
		});
		return () => {
			current = false;
		};
	}, [canAnimate, paused, reduced, selection]);

	useLayoutEffect(() => {
		progress.current?.style.setProperty("--assembly-progress", elapsed.current / hold);
		if (!playing) return;
		const start = performance.now() - elapsed.current;
		let frame;
		function tick(now) {
			elapsed.current = Math.min(hold, now - start);
			progress.current?.style.setProperty("--assembly-progress", elapsed.current / hold);
			if (elapsed.current === hold) {
				elapsed.current = 0;
				setSelection(({ index, run }) => ({ index: nextPackage(index), run: run + 1 }));
			} else frame = requestAnimationFrame(tick);
		}
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [playing, selection.run]);

	function select(index) {
		elapsed.current = 0;
		setPaused(true);
		setSelection(({ run }) => ({ index, run: run + 1 }));
	}

	return {
		index: selection.index,
		scene,
		complete,
		reduced,
		canAnimate,
		paused,
		progress,
		select,
		finish: setFinishedRun,
		toggle: () => setPaused((value) => !value),
	};
}
