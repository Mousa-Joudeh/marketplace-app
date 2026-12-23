import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { oneFrameScene, oneFrameStage } from "./one-frame-scene.js";
import styles from "./one-frame.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribe(onChange) {
	const media = window.matchMedia(motionQuery);
	const observer = new MutationObserver(onChange);
	media.addEventListener("change", onChange);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
	return () => {
		media.removeEventListener("change", onChange);
		observer.disconnect();
	};
}

function reducedMotion() {
	return window.matchMedia(motionQuery).matches || document.documentElement.classList.contains("reduce-motion");
}

export function OneFrame() {
	const { t } = useTranslation();
	const section = useRef(null);
	const [nearby, setNearby] = useState(() => typeof IntersectionObserver === "undefined");
	const [index, setIndex] = useState(0);
	const reduced = useSyncExternalStore(subscribe, reducedMotion, () => false);
	const stage = oneFrameScene.stages[reduced ? 0 : index];
	const [left, top, width, height] = stage.region;

	useEffect(() => {
		if (nearby) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) setNearby(true);
			},
			{ rootMargin: "600px 0px" },
		);
		observer.observe(section.current);
		return () => observer.disconnect();
	}, [nearby]);

	useEffect(() => {
		if (reduced) return;
		let frame;
		function update() {
			frame = undefined;
			const bounds = section.current.getBoundingClientRect();
			setIndex(oneFrameStage(bounds.top, bounds.height, window.innerHeight));
		}
		function schedule() {
			if (frame === undefined) frame = requestAnimationFrame(update);
		}
		update();
		window.addEventListener("scroll", schedule, { passive: true });
		window.addEventListener("resize", schedule);
		return () => {
			window.removeEventListener("scroll", schedule);
			window.removeEventListener("resize", schedule);
			if (frame !== undefined) cancelAnimationFrame(frame);
		};
	}, [reduced]);

	return (
		<section
			ref={section}
			className={styles.section}
			aria-label={t("oneFrame.label")}
		>
			<div className={styles.pin}>
				<div className={styles.steps}>
					{oneFrameScene.stages.map(({ id }, position) => {
						const Heading = position === 0 ? "h2" : "h3";
						const current = position === index;
						return (
							<div
								key={id}
								data-active={current}
								className={styles.step}
								aria-hidden={!reduced && !current}
							>
								<Heading>{t("oneFrame.stages." + id + ".title")}</Heading>
								<p>{t("oneFrame.stages." + id + ".description")}</p>
							</div>
						);
					})}
					<div
						className={styles.meter}
						aria-hidden="true"
					>
						{oneFrameScene.stages.map(({ id }, position) => (
							<i
								key={id}
								data-filled={position <= index}
							/>
						))}
					</div>
				</div>
				<figure className={styles.plate}>
					<img
						src={nearby ? oneFrameScene.image : undefined}
						alt={t("oneFrame.imageAlt")}
						width="1440"
						height="1080"
						loading="lazy"
						style={{ objectPosition: oneFrameScene.focalPoint.map((value) => value * 100 + "%").join(" ") }}
					/>
					<div
						className={styles.frame}
						style={{
							left: left * 100 + "%",
							top: top * 100 + "%",
							width: width * 100 + "%",
							height: height * 100 + "%",
						}}
					>
						<span
							className={styles.corners}
							aria-hidden="true"
						/>
						<span
							className={styles.tag}
							dir="auto"
						>
							{t("oneFrame.stages." + stage.id + ".tag")}
						</span>
					</div>
				</figure>
			</div>
		</section>
	);
}
