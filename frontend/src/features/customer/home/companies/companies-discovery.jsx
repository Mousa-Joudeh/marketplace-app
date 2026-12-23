import { Link } from "react-router";
import { providerPath } from "../../../../config/customer-catalog.js";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNearby } from "../use-nearby.js";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { providerDirectoryPaths } from "../../../../config/customer-catalog.js";
import { loadCompanies } from "./marketplace-companies.js";
import { TRANSITION_MS, useCompanyPlayback } from "./use-company-playback.js";
import styles from "./companies-discovery.module.css";

const emptyCompanies = [];

export function CompaniesDiscovery() {
	const { t } = useTranslation();
	const label = (key) => t("companiesDiscovery." + key);
	const section = useRef(null);
	const strip = useRef(null);
	const heading = useId();
	const preloaded = useRef(new Map());
	const [state, setState] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const nearby = useNearby(section);
	const [broken, setBroken] = useState({});
	const companies = state?.items ?? emptyCompanies;
	const playback = useCompanyPlayback(section, companies.length);
	const { active, reduced } = playback;
	const current = companies[active];
	const images = current?.backgrounds
		.filter((url) => !broken[url])
		.slice(0, 3)
		.map((url) => (
			<img
				key={url}
				src={url}
				alt=""
				onError={() => setBroken((images) => ({ ...images, [url]: true }))}
			/>
		));

	useEffect(() => {
		if (!nearby) return;
		const controller = new AbortController();
		loadCompanies(controller.signal).then(
			(items) => {
				if (!controller.signal.aborted) setState({ items });
			},
			() => {
				if (!controller.signal.aborted) setState({ error: true });
			},
		);
		return () => controller.abort();
	}, [nearby, attempt]);

	useEffect(() => {
		const node = section.current;
		const main = node.closest("main");
		if (!main?.parentElement) return;
		const layout = main.parentElement;
		const resize = new ResizeObserver(measure);
		function measure() {
			const height = Math.max(
				0,
				...Array.from(
					layout.querySelectorAll(":scope > header > nav"),
					(nav) => nav.getBoundingClientRect().height,
				),
			);
			node.style.setProperty("--companies-navbar-height", height + "px");
		}
		function observe() {
			resize.disconnect();
			layout.querySelectorAll(":scope > header").forEach((header) => {
				resize.observe(header);
				if (header.firstElementChild) resize.observe(header.firstElementChild, { box: "border-box" });
			});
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

	useEffect(() => {
		for (const company of [companies[active], companies[(active + 1) % companies.length]]) {
			for (const url of company?.backgrounds ?? []) {
				if (preloaded.current.has(url)) continue;
				const image = new Image();
				image.src = url;
				preloaded.current.set(url, image);
			}
		}
		const track = strip.current;
		const button = track?.children[active];
		if (!button) return;
		const bounds = track.getBoundingClientRect();
		const item = button.getBoundingClientRect();
		const delta =
			item.left < bounds.left
				? item.left - bounds.left
				: item.right > bounds.right
					? item.right - bounds.right
					: 0;
		if (delta) track.scrollBy({ left: delta, behavior: reduced ? "instant" : "smooth" });
	}, [active, companies, reduced]);

	function navigate(event, index) {
		const { key } = event;
		if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
		event.preventDefault();
		const rtl = event.currentTarget.matches(":dir(rtl)");
		const step = (key === "ArrowRight" ? 1 : -1) * (rtl ? -1 : 1);
		const next =
			key === "Home"
				? 0
				: key === "End"
					? companies.length - 1
					: (index + step + companies.length) % companies.length;
		playback.select(next);
		strip.current.children[next].focus({ preventScroll: true });
	}

	const transition = { duration: reduced ? 0 : TRANSITION_MS / 1000, ease: [0.22, 1, 0.36, 1] };

	return (
		<section
			className={styles.section}
			ref={section}
			aria-labelledby={heading}
			id="companies-discovery"
		>
			<header className={styles.header}>
				<h2 id={heading}>{label("title")}</h2>
				<CustomerButton
					icon={ArrowUpRight}
					directional
					to={providerDirectoryPaths.companies}
				>
					{label("explore")}
				</CustomerButton>
			</header>
			<AnimatePresence initial={false}>
				{current && (
					<motion.div
						key={current.slug}
						className={styles.scene}
						data-company={current.slug}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={transition}
					>
						<div
							className={styles.background}
							aria-hidden="true"
						>
							<motion.div
								className={styles.collage}
								initial={reduced ? false : { scale: 1.035 }}
								animate={{ scale: 1 }}
								transition={transition}
							>
								{images?.[0]}
								{images?.length > 1 && <div className={styles.sideImages}>{images.slice(1)}</div>}
							</motion.div>
						</div>
						<motion.div
							className={styles.identity}
							aria-hidden="true"
							initial={reduced ? false : { y: 16 }}
							animate={{ y: 0 }}
							exit={{ y: reduced ? 0 : -10 }}
							transition={transition}
						>
							<span>{current.name}</span>
						</motion.div>
						<motion.div
							className={styles.info}
							initial={reduced ? false : { y: 12 }}
							animate={{ y: 0 }}
							exit={{ y: reduced ? 0 : -8 }}
							transition={transition}
						>
							<h3>
								<Link
									to={providerPath(current.slug) ?? "/companies"}
									onFocus={() => playback.setFocused(true)}
									onBlur={() => playback.setFocused(false)}
								>
									{current.name}
								</Link>
							</h3>
							{current.tagline && <p className={styles.tagline}>{current.tagline}</p>}
							{(current.categories.length > 0 || current.city) && (
								<p className={styles.details}>
									{[...current.categories, current.city].filter(Boolean).join(" · ")}
								</p>
							)}
						</motion.div>
					</motion.div>
				)}
			</AnimatePresence>
			{!current && (
				<div
					className={styles.status}
					role="status"
				>
					<p>{label(state?.error ? "error" : state ? "empty" : "loading")}</p>
					{state?.error && (
						<CustomerButton
							onClick={() => {
								setState(null);
								setAttempt(attempt + 1);
							}}
						>
							{label("retry")}
						</CustomerButton>
					)}
				</div>
			)}
			{current && (
				<div
					className={styles.navigation}
					onPointerLeave={() => {
						playback.setHovered(null);
						playback.setTouching(false);
					}}
					onPointerDown={() => playback.setTouching(true)}
					onPointerUp={() => playback.setTouching(false)}
					onPointerCancel={() => playback.setTouching(false)}
					onLostPointerCapture={() => playback.setTouching(false)}
					onFocus={() => playback.setFocused(true)}
					onBlur={(event) => {
						if (!event.currentTarget.contains(event.relatedTarget)) playback.setFocused(false);
					}}
				>
					{companies.length > 1 && !reduced && (
						<button
							type="button"
							className={styles.playback}
							aria-label={label(playback.paused ? "play" : "pause")}
							onClick={() => playback.setPaused(!playback.paused)}
						>
							{playback.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
						</button>
					)}
					<div
						className={styles.strip}
						ref={strip}
						role="group"
						aria-label={label("select")}
					>
						{companies.map((company, index) => (
							<button
								type="button"
								key={company.slug}
								aria-current={active === index || undefined}
								aria-label={company.name}
								tabIndex={active === index ? 0 : -1}
								onPointerEnter={(event) => {
									if (event.pointerType === "mouse") playback.setHovered(index);
								}}
								onPointerLeave={() => playback.setHovered(null)}
								onClick={() => playback.select(index)}
								onKeyDown={(event) => navigate(event, index)}
							>
								<span>{company.name}</span>
							</button>
						))}
					</div>
				</div>
			)}
		</section>
	);
}
