import { Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import { goals, wrapGoal } from "./creative-goal-data.js";
import { CreativeGoalEcosystem } from "./creative-goal-ecosystem.jsx";
import { CreativeGoalShowroom } from "./creative-goal-showroom.jsx";
import { useGoalPlayback } from "./use-goal-playback.js";
import styles from "./creative-goals.module.css";

export function CreativeGoals() {
	const { t } = useTranslation();
	const { searching } = useCustomerSearch();
	const root = useRef(null);
	const buttons = useRef([]);
	const id = useId();
	const [interacting, setInteracting] = useState(false);
	const idle = useRef(null);
	useEffect(() => () => clearTimeout(idle.current), []);
	function markInteraction() {
		clearTimeout(idle.current);
		setInteracting(true);
		idle.current = setTimeout(() => setInteracting(false), 800);
	}
	const [focus, setFocus] = useState(false);
	const { index, paused, reduced, progress, select, toggle } = useGoalPlayback(
		root,
		interacting || focus || searching,
	);
	const spring = reduced ? { duration: 0 } : { type: "spring", stiffness: 285, damping: 32 };

	function navigate(event, position) {
		const next = { ArrowUp: position - 1, ArrowDown: position + 1, Home: 0, End: goals.length - 1 }[event.key];
		if (next === undefined) return;
		event.preventDefault();
		const destination = wrapGoal(next);
		select(destination);
		buttons.current[destination]?.focus({ preventScroll: true });
	}

	return (
		<section
			ref={root}
			className={styles.section}
			aria-labelledby={id + "-title"}
			onPointerMove={(event) => {
				if (event.pointerType !== "touch" && event.target.closest("[data-goal-interactive]")) markInteraction();
			}}
			onFocus={(event) =>
				setFocus(event.target.matches(":focus-visible") && !event.target.closest("[data-playback]"))
			}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
			}}
		>
			<div className={styles.body}>
				<div className={styles.navigation}>
					<header className={styles.intro}>
						<p>{t("creativeGoals.eyebrow")}</p>
						<h2 id={id + "-title"}>{t("creativeGoals.title")}</h2>
					</header>
					<LayoutGroup id={id}>
						<ol
							className={styles.goals}
							data-goal-interactive
						>
							{goals.map((goal, position) => {
								const active = index === position;
								const prefix = "creativeGoals.goals." + goal.id;
								const buttonId = id + "-goal-" + position;
								return (
									<motion.li
										key={goal.id}
										layout={reduced ? false : "position"}
										transition={spring}
										data-active={active}
									>
										<button
											type="button"
											id={buttonId}
											ref={(node) => {
												buttons.current[position] = node;
											}}
											className={styles.goal}
											aria-expanded={active}
											aria-controls={active ? buttonId + "-panel" : undefined}
											onClick={() => select(position)}
											onKeyDown={(event) => navigate(event, position)}
										>
											{active && (
												<motion.span
													aria-hidden="true"
													className={styles.indicator}
													layoutId="active-goal"
													transition={spring}
												/>
											)}
											<span
												aria-hidden="true"
												className={styles.number}
											>
												{String(position + 1).padStart(2, "0")}
											</span>
											<span>{t(prefix + ".label")}</span>
										</button>
										{active && (
											<motion.div
												role="region"
												aria-labelledby={buttonId}
												id={buttonId + "-panel"}
												className={styles.expanded}
												initial={reduced ? false : { opacity: 0, y: -6 }}
												animate={{ opacity: 1, y: 0 }}
												transition={reduced ? { duration: 0 } : { duration: 0.24 }}
											>
												<p>{t(prefix + ".description")}</p>
												<CreativeGoalEcosystem
													goal={goal}
													reduced={reduced}
												/>
											</motion.div>
										)}
									</motion.li>
								);
							})}
						</ol>
					</LayoutGroup>
					<div
						className={styles.playback}
						data-playback
					>
						<span
							dir="ltr"
							aria-label={t("customerHero.sceneCount", { current: index + 1, total: goals.length })}
						>
							{String(index + 1).padStart(2, "0")}{" "}
							<span className={styles.counterTotal}>/ {String(goals.length).padStart(2, "0")}</span>
						</span>
						<div
							className={styles.progress}
							ref={progress}
							aria-hidden="true"
							style={{ "--complete": index / goals.length, "--segment": 1 / goals.length }}
						>
							<span />
						</div>
						<button
							type="button"
							onClick={toggle}
							disabled={reduced}
							aria-label={t(
								reduced
									? "customerHero.reducedAutoplay"
									: paused
										? "customerHero.resume"
										: "customerHero.pause",
							)}
						>
							{paused || reduced ? (
								<Play
									size={16}
									fill="currentColor"
									aria-hidden="true"
								/>
							) : (
								<Pause
									size={16}
									fill="currentColor"
									aria-hidden="true"
								/>
							)}
						</button>
					</div>
				</div>
				<div className={styles.presentation}>
					<p>{t("creativeGoals.intro")}</p>
					<CreativeGoalShowroom
						index={index}
						reduced={reduced}
						onSelect={(next, fromKeyboard) => {
							select(next);
							if (fromKeyboard) buttons.current[next]?.focus({ preventScroll: true });
						}}
						onInteract={markInteraction}
					/>
				</div>
			</div>
		</section>
	);
}
