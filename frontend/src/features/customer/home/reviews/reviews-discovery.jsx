import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useNearby } from "../use-nearby.js";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { loadReviews } from "./marketplace-reviews.js";
import { ReviewDome } from "./review-dome.jsx";
import { ReviewPill } from "./review-pill.jsx";
import styles from "./reviews-discovery.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeMotion(callback) {
	const query = window.matchMedia(motionQuery);
	query.addEventListener("change", callback);
	return () => query.removeEventListener("change", callback);
}

export function ReviewsDiscovery() {
	const { t, i18n } = useTranslation();
	const label = (key, values) => t("reviewsDiscovery." + key, values);
	const heading = useId();
	const section = useRef(null);
	const [result, setResult] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const nearby = useNearby(section);
	const [selected, setSelected] = useState(null);
	const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(motionQuery).matches);

	useEffect(() => {
		if (!nearby) return;
		const controller = new AbortController();
		loadReviews(controller.signal).then(
			(items) => {
				if (!controller.signal.aborted) setResult({ items });
			},
			() => {
				if (!controller.signal.aborted) setResult({ error: true });
			},
		);
		return () => controller.abort();
	}, [nearby, attempt]);

	useEffect(() => {
		const node = section.current;
		const layout = node.closest("main")?.parentElement;
		if (!layout) return;
		const resize = new ResizeObserver(measure);
		function measure() {
			const heights = [...layout.querySelectorAll(":scope > header > nav")].map(
				(nav) => nav.getBoundingClientRect().height,
			);
			node.style.setProperty("--reviews-navbar-height", Math.max(0, ...heights) + "px");
		}
		function observe() {
			resize.disconnect();
			layout
				.querySelectorAll(":scope > header > nav")
				.forEach((nav) => resize.observe(nav, { box: "border-box" }));
			measure();
		}
		const mutation = new MutationObserver(observe);
		mutation.observe(layout, { childList: true });
		observe();
		return () => {
			resize.disconnect();
			mutation.disconnect();
		};
	}, []);

	return (
		<section
			id="reviews-discovery"
			className={styles.section}
			ref={section}
			aria-labelledby={heading}
		>
			<header className={styles.heading}>
				<h2 id={heading}>{label("title")}</h2>
				<p>{label("subtitle")}</p>
			</header>
			{result?.items?.length ? (
				<ReviewDome
					reviews={result.items}
					label={label}
					reduced={reduced}
					expanded={Boolean(selected)}
					onSelect={(review, origin) => setSelected({ review, origin })}
				/>
			) : (
				<div
					className={styles.status}
					role="status"
				>
					<p>{label(result?.error ? "error" : result ? "empty" : "loading")}</p>
					{result?.error && (
						<CustomerButton
							onClick={() => {
								setResult(null);
								setAttempt(attempt + 1);
							}}
						>
							{label("retry")}
						</CustomerButton>
					)}
				</div>
			)}
			{selected && (
				<ReviewPill
					{...selected}
					label={label}
					reduced={reduced}
					language={i18n.resolvedLanguage}
					onClose={() => {
						setSelected(null);
						requestAnimationFrame(() => selected.origin.focus({ preventScroll: true }));
					}}
				/>
			)}
		</section>
	);
}
