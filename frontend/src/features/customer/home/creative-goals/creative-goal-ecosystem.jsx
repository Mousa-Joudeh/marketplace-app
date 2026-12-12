import { useEffect, useId, useRef, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import styles from "./creative-goals.module.css";

const duration = 3.8;

function connector(center, x, top) {
	const bend = Math.min(11, Math.abs(x - center) / 2);
	const direction = Math.sign(x - center);
	const branch = top / 2;
	return bend < 2
		? `M${center} 0V${top}`
		: `M${center} 0V${branch - 8}Q${center} ${branch} ${center + bend * direction} ${branch}H${x - bend * direction}Q${x} ${branch} ${x} ${branch + 8}V${top}`;
}

function useBeamPaths(root) {
	const [geometry, setGeometry] = useState(null);

	useEffect(() => {
		const host = root.current;
		const buttons = [...host.querySelectorAll("button")];
		function measure() {
			const bounds = host.getBoundingClientRect();
			if (!bounds.width) return;
			const center = bounds.width / 2;
			const items = buttons.map((button, index) => {
				const box = button.getBoundingClientRect();
				const left = box.left - bounds.left + 0.5;
				const top = box.top - bounds.top + 0.5;
				const right = left + box.width - 1;
				const bottom = top + box.height - 1;
				const x = (left + right) / 2;
				const r = 6;
				const beam = connector(center, x, top);
				const outline = `H${right - r}Q${right} ${top} ${right} ${top + r}V${bottom - r}Q${right} ${bottom} ${right - r} ${bottom}H${left + r}Q${left} ${bottom} ${left} ${bottom - r}V${top + r}Q${left} ${top} ${left + r} ${top}H${x}`;
				const connectorLength = top + Math.abs(x - center);
				const arrival = connectorLength / (connectorLength + 2 * (box.width + box.height));
				return { beam, trace: beam + outline, arrival, delay: index * 0.24 };
			});
			setGeometry({ width: bounds.width, height: bounds.height, items });
		}
		const observer = new ResizeObserver(measure);
		observer.observe(host);
		buttons.forEach((button) => observer.observe(button));
		measure();
		return () => observer.disconnect();
	}, [root]);

	return geometry;
}

export function CreativeGoalEcosystem({ goal, reduced }) {
	const { t } = useTranslation();
	const { openSearch } = useCustomerSearch();
	const [hovered, setHovered] = useState(-1);
	const [focused, setFocused] = useState(-1);
	const id = useId();
	const root = useRef(null);
	const geometry = useBeamPaths(root);
	const highlighted = hovered >= 0 ? hovered : focused;

	return (
		<div
			className={styles.ecosystem}
			ref={root}
		>
			{geometry && (
				<svg
					aria-hidden="true"
					className={styles.beams}
					viewBox={`0 0 ${geometry.width} ${geometry.height}`}
				>
					{geometry.items.map(({ beam, trace, delay }, index) => (
						<g key={index}>
							<path
								d={beam}
								data-lit={highlighted === index}
							/>
							{!reduced && (
								<motion.path
									className={styles.trace}
									d={trace}
									pathLength={1}
									initial={{ strokeDashoffset: 0.16 }}
									animate={{ strokeDashoffset: [0.16, -1] }}
									transition={{ duration, repeat: Infinity, delay, ease: "linear" }}
								/>
							)}
						</g>
					))}
				</svg>
			)}
			<div
				className={styles.resources}
				onPointerLeave={() => setHovered(-1)}
			>
				<LayoutGroup id={id}>
					{goal.resources.map(([category, query], index) => {
						const timing = geometry?.items[index];
						return (
							<button
								key={category + query}
								type="button"
								onPointerEnter={(event) => {
									if (event.pointerType !== "touch") setHovered(index);
								}}
								onFocus={() => setFocused(index)}
								onBlur={() => setFocused(-1)}
								data-customer-search-trigger
								aria-haspopup="dialog"
								onClick={(event) =>
									openSearch(event, { category, query: t("creativeGoals.queries." + query) })
								}
							>
								{highlighted === index && (
									<motion.span
										className={styles.highlight}
										layoutId="resource-highlight"
										transition={
											reduced ? { duration: 0 } : { type: "spring", stiffness: 390, damping: 32 }
										}
									/>
								)}
								{timing && !reduced && (
									<motion.span
										aria-hidden="true"
										className={styles.arrival}
										initial={{ opacity: 0 }}
										animate={{ opacity: [0, 0, 0.7, 0, 0] }}
										transition={{
											duration,
											delay: timing.delay,
											repeat: Infinity,
											times: [
												0,
												Math.max(0, timing.arrival - 0.015),
												timing.arrival + 0.04,
												timing.arrival + 0.2,
												1,
											],
										}}
									/>
								)}
								<span>{t("customerSearch.categories." + category)}</span>
								<strong>{t("creativeGoals.queries." + query)}</strong>
							</button>
						);
					})}
				</LayoutGroup>
			</div>
		</div>
	);
}
