import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import { examples } from "./production-package-data.js";
import { usePackagePlayback } from "./use-package-playback.js";
import styles from "./production-packages.module.css";

export function ProductionPackages() {
	const { t } = useTranslation();
	const { openSearch, searching } = useCustomerSearch();
	const root = useRef(null);
	const selector = useRef(null);
	const heading = useId();
	const [hover, setHover] = useState(false);
	const [focus, setFocus] = useState(false);
	const playback = usePackagePlayback(root, hover || focus || searching);
	const copy = (key) => t("productionPackages." + key);
	const active = examples[playback.index];
	const activeTitle = copy(active.id + ".title");
	const scene = playback.scene;
	const staged = scene && examples[scene.index];

	useEffect(() => {
		const rail = selector.current;
		if (!playback.canAnimate || rail.scrollWidth <= rail.clientWidth) return;
		const current = rail.children[playback.index].getBoundingClientRect();
		const viewport = rail.getBoundingClientRect();
		if (current.left < viewport.left || current.right > viewport.right) {
			rail.scrollBy({
				left: current.left < viewport.left ? current.left - viewport.left : current.right - viewport.right,
				behavior: "instant",
			});
		}
	}, [playback.canAnimate, playback.index]);

	return (
		<section
			ref={root}
			id="production-packages"
			className={styles.section}
			aria-labelledby={heading}
			onFocus={() => setFocus(true)}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
			}}
		>
			<header className={styles.header}>
				<div>
					<p className={styles.eyebrow}>{copy("eyebrow")}</p>
					<h2 id={heading}>{copy("heading")}</h2>
					<p>{copy("description")}</p>
				</div>
				<CustomerButton
					variant="primary"
					icon={ArrowUpRight}
					directional
					data-customer-search-trigger
					aria-haspopup="dialog"
					onClick={(event) => openSearch(event, { category: "packages", query: "" })}
				>
					{copy("explore")}
				</CustomerButton>
			</header>
			<div className={styles.assembly}>
				<ul
					ref={selector}
					className={styles.selector}
					aria-label={copy("examples")}
					onPointerEnter={(event) => {
						if (event.pointerType === "mouse") setHover(true);
					}}
					onPointerLeave={() => setHover(false)}
				>
					{examples.map(({ id }, index) => {
						const current = index === playback.index;
						return (
							<li
								key={id}
								className={styles.option}
								data-active={current}
							>
								<button
									type="button"
									aria-pressed={current}
									onClick={() => playback.select(index)}
								>
									<span>{String(index + 1).padStart(2, "0")}</span>
									{copy(id + ".title")}
								</button>
								<div
									className={styles.expansion}
									aria-hidden={!current}
								>
									<div>
										<p>{copy(id + ".summary")}</p>
										<ul>
											{[0, 1, 2].map((layer) => (
												<li key={layer}>{copy(id + ".layer" + layer)}</li>
											))}
										</ul>
									</div>
								</div>
								{current && (
									<div className={styles.controls}>
										<span
											ref={playback.progress}
											className={styles.progress}
											aria-hidden="true"
										>
											<span />
										</span>
										{!playback.reduced && (
											<CustomerButton
												icon={playback.paused ? Play : Pause}
												aria-label={copy(playback.paused ? "play" : "pause")}
												onClick={playback.toggle}
												className={styles.play}
											/>
										)}
									</div>
								)}
							</li>
						);
					})}
				</ul>
				<div
					className={styles.stage}
					role="group"
					aria-label={copy("stage")}
				>
					{scene && (
						<div
							key={scene.run}
							className={styles.scene}
							data-running={playback.canAnimate}
							data-complete={playback.complete || playback.reduced}
							onAnimationEnd={(event) => {
								if (event.target === event.currentTarget) playback.finish(scene.run);
							}}
						>
							{scene.backdrop && !playback.reduced && (
								<img
									className={styles.backdrop}
									src={scene.backdrop}
									alt=""
								/>
							)}
							{scene.final && (
								<img
									className={styles.final}
									src={scene.final}
									alt=""
								/>
							)}
							{scene.layers.map(
								(url, index) =>
									url && (
										<div
											key={url}
											className={styles.layer}
											data-layer={index}
										>
											<img
												src={url}
												alt=""
											/>
											<span>{copy(staged.id + ".layer" + index)}</span>
										</div>
									),
							)}
						</div>
					)}
					<div
						className={styles.corners}
						aria-hidden="true"
					/>
					<div className={styles.caption}>
						<span>{copy("illustrative")}</span>
						<strong>{staged && copy(staged.id + ".title")}</strong>
					</div>
				</div>
			</div>
			<div className={styles.footer}>
				<p>{copy("disclaimer")}</p>
				<CustomerButton
					icon={ArrowUpRight}
					directional
					data-customer-search-trigger
					aria-haspopup="dialog"
					onClick={(event) => openSearch(event, { category: "packages", query: activeTitle })}
				>
					{copy("matching")}
				</CustomerButton>
			</div>
		</section>
	);
}
