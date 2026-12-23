import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useNearby } from "../use-nearby.js";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { providerDirectoryPaths } from "../../../../config/customer-catalog.js";
import { loadCreatives } from "../../creatives/marketplace-creatives.js";
import { CreativeFocusStage } from "./creative-focus-stage.jsx";
import styles from "./creatives-discovery.module.css";

const reducedMotion = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(callback) {
	const media = window.matchMedia(reducedMotion);
	media.addEventListener("change", callback);
	return () => media.removeEventListener("change", callback);
}

function prefersReducedMotion() {
	return window.matchMedia(reducedMotion).matches;
}

export function CreativesDiscovery() {
	const { t } = useTranslation();
	const heading = useId();
	const [result, setResult] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const section = useRef(null);
	const nearby = useNearby(section);
	const mediaReduced = useSyncExternalStore(subscribeToMotion, prefersReducedMotion);
	const label = (key) => t("creativesDiscovery." + key);

	useEffect(() => {
		if (!nearby) return;
		const controller = new AbortController();
		loadCreatives(controller.signal).then(
			(items) => {
				if (!controller.signal.aborted) setResult({ attempt, items });
			},
			() => {
				if (!controller.signal.aborted) setResult({ attempt, error: true });
			},
		);
		return () => controller.abort();
	}, [nearby, attempt]);

	const ready = result?.attempt === attempt;
	const items = ready ? result.items : null;
	return (
		<section
			ref={section}
			id="creative-focus"
			className={styles.section}
			aria-labelledby={heading}
		>
			<header className={styles.header}>
				<div>
					<p>{label("eyebrow")}</p>
					<h2 id={heading}>{label("title")}</h2>
				</div>
				<CustomerButton
					icon={ArrowUpRight}
					directional
					to={providerDirectoryPaths.creatives}
				>
					{label("explore")}
				</CustomerButton>
			</header>
			{items?.length > 0 ? (
				<CreativeFocusStage
					items={items}
					reduced={mediaReduced}
					label={label}
				/>
			) : (
				<div
					className={styles.status}
					role="status"
				>
					<p>{label(!ready ? "loading" : result.error ? "error" : "empty")}</p>
					{ready && result.error && (
						<CustomerButton onClick={() => setAttempt((value) => value + 1)}>
							{label("retry")}
						</CustomerButton>
					)}
				</div>
			)}
		</section>
	);
}
