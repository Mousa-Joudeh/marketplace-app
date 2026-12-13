import { useId, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { CreativeArtifacts } from "./creative-artifacts.jsx";
import { useCreativeConvergence } from "./use-creative-convergence.js";
import styles from "./project-workspace.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeMotion(callback) {
	const media = window.matchMedia(motionQuery);
	media.addEventListener("change", callback);
	return () => media.removeEventListener("change", callback);
}

export function ProjectWorkspace() {
	const { t } = useTranslation();
	const label = (key) => t("projectWorkspace." + key);
	const heading = useId();
	const unavailable = useId();
	const root = useRef(null);
	const stage = useRef(null);
	const settings = useRef({ paused: false, focus: null });
	const [paused, setPaused] = useState(false);
	const [focus, setFocus] = useState(null);
	const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(motionQuery).matches);
	useCreativeConvergence(root, stage, settings);

	function focusPiece(index) {
		settings.current.focus = index;
		setFocus(index);
	}

	return (
		<section
			ref={root}
			id="project-workspace"
			data-paused={paused}
			className={styles.section}
			aria-labelledby={heading}
			onKeyDown={(event) => {
				if (event.key === "Escape") focusPiece(null);
			}}
		>
			<div
				className={styles.stage}
				ref={stage}
				data-focused={focus !== null}
			>
				<CreativeArtifacts
					label={label}
					focus={focus}
					onFocus={focusPiece}
					onBlur={(index) => {
						if (settings.current.focus === index) focusPiece(null);
					}}
					onSelect={(index) => focusPiece(settings.current.focus === index ? null : index)}
				/>
			</div>
			<header className={styles.content}>
				<p className={styles.eyebrow}>{label("eyebrow")}</p>
				<h2 id={heading}>{label("title")}</h2>
				<p className={styles.subtitle}>{label("subtitle")}</p>
				<CustomerButton
					variant="primary"
					icon={ArrowUpRight}
					directional
					aria-disabled="true"
					aria-describedby={unavailable}
					className={styles.cta}
				>
					{label("cta")}
				</CustomerButton>
				<span
					id={unavailable}
					className={styles.srOnly}
				>
					{label("unavailable")}
				</span>
			</header>
			{!reduced && (
				<button
					type="button"
					className={styles.playback}
					aria-label={label(paused ? "play" : "pause")}
					onClick={() => {
						settings.current.paused = !paused;
						setPaused(!paused);
					}}
				>
					{paused ? (
						<Play
							size={15}
							aria-hidden="true"
						/>
					) : (
						<Pause
							size={15}
							aria-hidden="true"
						/>
					)}
				</button>
			)}
		</section>
	);
}
