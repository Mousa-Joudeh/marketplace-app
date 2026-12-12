import { useRef } from "react";
import { motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { goals } from "./creative-goal-data.js";
import styles from "./creative-goals.module.css";

export function CreativeGoalShowroom({ index, reduced, onSelect, onInteract }) {
	const { t } = useTranslation();
	const gesture = useRef({ time: -Infinity, delta: 0, consumed: false });

	function onWheel(event) {
		if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
		onInteract();
		const now = performance.now();
		const previous = gesture.current;
		const burst = now - previous.time < 170 && Math.sign(previous.delta) === Math.sign(event.deltaY);
		const delta =
			(burst ? previous.delta : 0) +
			event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
		const consumed = burst && previous.consumed;
		const step = !consumed && Math.abs(delta) >= 65;
		gesture.current = { time: now, delta, consumed: consumed || step };
		if (step) onSelect(index + Math.sign(delta));
	}
	const spring = reduced ? { duration: 0 } : { type: "spring", stiffness: 245, damping: 29, mass: 0.9 };

	return (
		<div
			className={styles.showroom}
			data-goal-interactive
			onWheel={onWheel}
			role="group"
			aria-label={t("creativeGoals.preview")}
		>
			{goals.map((goal, position) => {
				const distance = ((position - index + goals.length + 3) % goals.length) - 3;
				const active = distance === 0;
				const nearby = Math.abs(distance) <= 1;
				const prefix = "creativeGoals.goals." + goal.id;
				return (
					<motion.figure
						key={goal.id}
						className={styles.slide}
						data-active={active}
						aria-hidden={!nearby}
						initial={false}
						animate={{
							y: distance * 88 + "%",
							scale: active ? 1 : 0.67,
							opacity: active ? 1 : nearby ? 0.63 : 0,
						}}
						transition={spring}
						style={{ zIndex: active ? 2 : nearby ? 1 : 0, pointerEvents: nearby ? "auto" : "none" }}
					>
						<img
							src={goal.image}
							alt=""
							loading="lazy"
							style={{ objectPosition: goal.crop, scale: goal.zoom || 1 }}
						/>
						<figcaption aria-hidden={!active}>
							<strong>{t(prefix + ".headline")}</strong>
							<span>{t(prefix + ".description")}</span>
						</figcaption>
						{nearby && !active && (
							<button
								type="button"
								className={styles.neighbor}
								aria-label={t(prefix + ".label")}
								onClick={(event) => onSelect(position, event.detail === 0)}
							/>
						)}
					</motion.figure>
				);
			})}
		</div>
	);
}
