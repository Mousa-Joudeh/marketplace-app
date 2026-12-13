import { useEffect } from "react";

export const CYCLE_MS = 8000;
const positions = [
	[-0.28, -0.23, -8, 24],
	[0.27, -0.23, 7, -28],
	[0.34, 0.05, 5, 35],
	[0.25, 0.27, -6, -12],
	[-0.34, 0.04, 4, 40],
	[-0.25, 0.27, -5, -18],
];
const mobilePositions = [
	[-0.29, -0.25, -7, 0],
	[0.02, -0.33, 5, 0],
	[0.29, -0.23, 6, 0],
	[0.29, 0.25, -5, 0],
	[-0.02, 0.33, 5, 0],
	[-0.3, 0.25, -6, 0],
];
const smooth = (value) => value * value * (3 - 2 * value);
const mix = (a, b, amount) => a + (b - a) * amount;

export function convergenceAt(elapsed, index, compact = false) {
	const time = ((elapsed % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
	const progress = time < 3000 ? smooth(time / 3000) : time < 6800 ? 1 : 1 - smooth((time - 6800) / 1200);
	const assembly =
		time < 3600
			? 0
			: time < 4800
				? smooth((time - 3600) / 1200)
				: time < 6800
					? 1
					: 1 - smooth((time - 6800) / 1200);
	const pulse = time < 3000 || time > 3600 ? 0 : Math.sin(Math.PI * Math.min(1, (time - 3000) / 600));
	const angle = (index * Math.PI) / 3 + Math.PI * 0.12 + progress * 1.05;
	const side = Math.sin(angle);
	const depth = Math.cos(angle);
	const [x, y, tilt, z] = (compact ? mobilePositions : positions)[index];
	return {
		x: mix(side * (compact ? 0.36 : 0.345), x, assembly),
		y: mix(depth * (compact ? 0.33 : 0.31) - side * (compact ? 0.02 : 0.105), y, assembly),
		z: mix(depth * (compact ? 60 : 325), z, assembly),
		turn: mix(-side * (compact ? 35 : 59), tilt, assembly),
		tilt: mix(-side * 7, tilt, assembly),
		scale: mix(0.93 + depth * 0.12, compact ? 0.94 : 0.81, assembly),
		pulse: index === 1 ? pulse : 0,
	};
}

export function useCreativeConvergence(section, stage, settings) {
	useEffect(() => {
		const root = section.current;
		const canvas = stage.current;
		const pieces = [...canvas.querySelectorAll("[data-artifact]")];
		const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
		const pointer = window.matchMedia("(hover: hover) and (pointer: fine)");
		let frame = 0;
		let elapsed = 0;
		let previous = 0;
		let visible = false;
		let width = 0;
		let height = 0;
		let cursorX = 0;
		let cursorY = 0;
		let lookX = 0;
		let lookY = 0;

		function paint() {
			const compact = width < 700;
			const reduced = motion.matches;
			for (const [index, piece] of pieces.entries()) {
				const state = convergenceAt(reduced ? 5000 : elapsed, index, compact);
				const z = reduced ? 0 : state.z * Math.min(1, width / 1280);
				piece.style.transform =
					"translate3d(" +
					(state.x * width + (lookX * z) / 95) +
					"px," +
					(state.y * height + (lookY * z) / 95) +
					"px," +
					z +
					"px) rotateY(" +
					(reduced ? 0 : state.turn) +
					"deg) rotateZ(" +
					state.tilt +
					"deg) scale(" +
					state.scale +
					")";
				piece.style.setProperty("--pulse", state.pulse);
			}
		}

		function tick(now) {
			frame = 0;
			if (!visible || document.hidden || motion.matches) {
				previous = 0;
				return;
			}
			const delta = previous ? now - previous : 0;
			previous = now;
			const state = settings.current;
			if (state.paused || state.focus !== null) {
				frame = requestAnimationFrame(tick);
				return;
			}
			elapsed = (elapsed + delta) % CYCLE_MS;
			lookX += (cursorX - lookX) * 0.08;
			lookY += (cursorY - lookY) * 0.08;
			paint();
			frame = requestAnimationFrame(tick);
		}

		function sync() {
			root.dataset.motionActive = String(visible && !document.hidden && !motion.matches);
			if (frame) cancelAnimationFrame(frame);
			previous = 0;
			if (motion.matches) lookX = lookY = cursorX = cursorY = 0;
			paint();
			if (visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
		}

		function size() {
			width = canvas.clientWidth;
			height = canvas.clientHeight;
			paint();
		}

		function aim(event) {
			if (!pointer.matches || motion.matches || event.pointerType !== "mouse") return;
			const bounds = root.getBoundingClientRect();
			cursorX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 14;
			cursorY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 10;
		}

		function resetAim() {
			cursorX = cursorY = 0;
		}
		function measureNavbar() {
			const layout = root.closest("main")?.parentElement;
			const navs = layout?.querySelectorAll(":scope > header > nav") ?? [];
			root.style.setProperty(
				"--workspace-navbar-height",
				Math.max(0, ...Array.from(navs, (nav) => nav.getBoundingClientRect().height)) + "px",
			);
		}

		const resize = new ResizeObserver(() => {
			measureNavbar();
			size();
		});
		const layout = root.closest("main")?.parentElement;
		function observeSize() {
			resize.disconnect();
			resize.observe(canvas);
			layout
				?.querySelectorAll(":scope > header > nav")
				.forEach((nav) => resize.observe(nav, { box: "border-box" }));
			measureNavbar();
			size();
		}
		const mutation = new MutationObserver(observeSize);
		if (layout) mutation.observe(layout, { childList: true });
		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			sync();
		});
		observer.observe(root);
		observeSize();
		root.addEventListener("pointermove", aim);
		root.addEventListener("pointerleave", resetAim);
		document.addEventListener("visibilitychange", sync);
		motion.addEventListener("change", sync);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			resize.disconnect();
			mutation.disconnect();
			root.removeEventListener("pointermove", aim);
			root.removeEventListener("pointerleave", resetAim);
			document.removeEventListener("visibilitychange", sync);
			motion.removeEventListener("change", sync);
		};
	}, [section, stage, settings]);
}
