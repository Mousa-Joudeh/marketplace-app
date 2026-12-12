import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { heroScenes } from "./hero-scenes.js";
import styles from "./customer-hero.module.css";

export function HeroFilmstrip({ index, onSelect, onHoverChange, onFocusChange, onDragChange }) {
	const { t } = useTranslation();
	const track = useRef(null);
	const gesture = useRef(null);
	const suppressClick = useRef(false);

	useLayoutEffect(() => {
		const rail = track.current;
		const selected = rail.querySelector('[aria-pressed="true"]');
		const rtl = rail.matches(":dir(rtl)");
		const origin = rail.scrollLeft;
		const target = () => {
			const bounds = rail.getBoundingClientRect();
			const card = selected.getBoundingClientRect();
			return rail.scrollLeft + (rtl ? card.right - bounds.right + 3 : card.left - bounds.left - 3);
		};

		if (
			window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
			document.documentElement.classList.contains("reduce-motion")
		) {
			rail.scrollLeft = target();
			return;
		}

		const started = performance.now();
		let frame;
		function align(now) {
			if (gesture.current?.dragging) return;
			const seconds = (now - started) / 1000;
			if (seconds >= 0.5) {
				rail.scrollLeft = target();
				return;
			}
			const fraction =
				1 - Math.exp(-16.667 * seconds) * (Math.cos(3.333 * seconds) + 5 * Math.sin(3.333 * seconds));
			rail.scrollLeft = origin + (target() - origin) * fraction;
			frame = requestAnimationFrame(align);
		}
		frame = requestAnimationFrame(align);
		return () => cancelAnimationFrame(frame);
	}, [index]);

	function onKeyDown(event) {
		const rtl = event.currentTarget.matches(":dir(rtl)");
		const moves = {
			ArrowLeft: index + (rtl ? 1 : -1),
			ArrowRight: index + (rtl ? -1 : 1),
			Home: 0,
			End: heroScenes.length - 1,
		};
		if (!Object.hasOwn(moves, event.key)) return;
		event.preventDefault();
		const next = onSelect(moves[event.key]);
		track.current.querySelectorAll("button")[next].focus({ preventScroll: true });
	}

	function onPointerDown(event) {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick.current = false;
		gesture.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			scroll: event.currentTarget.scrollLeft,
			tile: event.target.closest("button, [data-loop-index]"),
			dragging: false,
		};
	}

	function onPointerMove(event) {
		const start = gesture.current;
		if (!start || start.id !== event.pointerId) return;
		const offset = event.clientX - start.x;
		if (!start.dragging) {
			if (Math.abs(offset) < 12 || Math.abs(offset) < Math.abs(event.clientY - start.y)) return;
			start.dragging = true;
			event.currentTarget.setPointerCapture(event.pointerId);
			event.currentTarget.dataset.dragging = "true";
			onDragChange(true);
		}
		const rail = event.currentTarget;
		const target = start.scroll - offset;
		rail.scrollLeft = target;
		rail.style.setProperty("--rail-pull", (rail.scrollLeft - target) * 0.08 + "px");
	}

	function finishPointer(event) {
		const start = gesture.current;
		if (!start || start.id !== event.pointerId) return;
		gesture.current = null;
		delete event.currentTarget.dataset.dragging;
		event.currentTarget.style.removeProperty("--rail-pull");
		if (!start.dragging) {
			const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
			if (event.type === "pointerup" && event.pointerType === "touch" && start.tile && distance < 12) {
				suppressClick.current = true;
				onSelect(Number(start.tile.dataset.loopIndex ?? start.tile.value));
			}
			return;
		}
		onDragChange(false);
		suppressClick.current = true;
		if (event.type !== "pointerup") return;
		const offset = event.clientX - start.x;
		const threshold = Math.max(24, event.currentTarget.clientWidth * 0.045);
		if (Math.abs(offset) < threshold) {
			event.currentTarget.scrollLeft = start.scroll;
			return;
		}
		const direction = event.currentTarget.matches(":dir(rtl)") ? 1 : -1;
		onSelect(index + Math.sign(offset) * direction);
	}

	return (
		<div className={styles.filmstrip}>
			<div
				className={styles.track}
				ref={track}
				role="group"
				aria-label={t("customerHero.projectType")}
				onKeyDown={onKeyDown}
				onClick={(event) => {
					const loopCard = event.target.closest("[data-loop-index]");
					if (loopCard && !suppressClick.current) onSelect(Number(loopCard.dataset.loopIndex));
				}}
				onFocus={() => onFocusChange(true)}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) onFocusChange(false);
				}}
				onPointerEnter={(event) => {
					if (event.pointerType !== "touch") onHoverChange(true);
				}}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={finishPointer}
				onPointerCancel={finishPointer}
				onLostPointerCapture={(event) => {
					if (event.target === event.currentTarget) finishPointer(event);
				}}
				onPointerLeave={(event) => {
					onHoverChange(false);
					if (!gesture.current?.dragging) finishPointer(event);
				}}
			>
				{heroScenes.map((scene, sceneIndex) => (
					<button
						key={scene.id}
						type="button"
						value={sceneIndex}
						aria-pressed={sceneIndex === index}
						tabIndex={sceneIndex === index ? 0 : -1}
						onClick={(event) => {
							if (!suppressClick.current || event.detail === 0) onSelect(sceneIndex);
						}}
					>
						<img
							src={scene.image}
							alt=""
							draggable="false"
						/>
						<span>{t("customerHero.scenes." + scene.id + ".label")}</span>
					</button>
				))}
				{heroScenes.slice(0, -1).map((scene, sceneIndex) => (
					<span
						key={scene.id}
						className={styles.loopCard}
						aria-hidden="true"
						data-loop-index={sceneIndex}
					>
						<img
							src={scene.image}
							alt=""
							draggable="false"
						/>
						<span>{t("customerHero.scenes." + scene.id + ".label")}</span>
					</span>
				))}
			</div>
		</div>
	);
}
