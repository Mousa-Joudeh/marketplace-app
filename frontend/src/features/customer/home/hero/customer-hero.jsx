import { CalendarDays } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Select } from "@base-ui/react/select";
import { useTranslation } from "react-i18next";
import { HeroFilmstrip } from "./hero-filmstrip.jsx";
import { heroScenes, sceneInterval, wrapScene } from "./hero-scenes.js";
import styles from "./customer-hero.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";
const categories = ["all", "spaces", "services", "packages", "creatives", "companies"];
const paths = {
	all: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
	spaces: "M3 21V10l9-7 9 7v11zM9 21v-7h6v7",
	services: "m14 5 5 5M4 20l4-1L21 6l-3-3L5 16z",
	packages: "M3 7l9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10",
	creatives: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 8 0 0 1 16 0",
	companies: "M5 21V3h14v18M9 7h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1M3 21h18",
	search: "m20 20-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
	arrow: "M4 12h15m-6-6 6 6-6 6",

	chevron: "m6 9 6 6 6-6",
	check: "m5 12 4 4L19 6",
	plan: "M5 5h14v16H5zM9 2v5m6-5v5M5 9h14m-10 4h6m-6 4h4",
};

function Icon({ name, className }) {
	return (
		<svg
			className={className}
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.7"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={paths[name]} />
		</svg>
	);
}

function subscribeToMotion(onChange) {
	const media = window.matchMedia(motionQuery);
	const root = new MutationObserver(onChange);
	media.addEventListener("change", onChange);
	root.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
	return () => {
		root.disconnect();
		media.removeEventListener("change", onChange);
	};
}

function prefersReducedMotion() {
	return window.matchMedia(motionQuery).matches || document.documentElement.classList.contains("reduce-motion");
}

function useScenePlayback(root, held) {
	const [{ index, run, previous }, setScene] = useState({ index: 0, run: 0, previous: null });

	const [onscreen, setOnscreen] = useState(true);
	const [visible, setVisible] = useState(true);
	const reduced = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, () => false);
	const progress = useRef(null);
	const elapsed = useRef(0);
	const playing = !held && onscreen && visible && !reduced;

	useEffect(() => {
		const observer = new IntersectionObserver(([entry]) => setOnscreen(entry.isIntersecting), { threshold: 0.2 });
		observer.observe(root.current);
		const updateVisibility = () => setVisible(!document.hidden);
		updateVisibility();
		document.addEventListener("visibilitychange", updateVisibility);
		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", updateVisibility);
		};
	}, [root]);

	useEffect(() => {
		progress.current.style.setProperty("--elapsed", elapsed.current / sceneInterval);
		if (!playing) return;
		const started = performance.now() - elapsed.current;
		let frame;
		function tick(now) {
			elapsed.current = Math.min(sceneInterval, now - started);
			progress.current.style.setProperty("--elapsed", elapsed.current / sceneInterval);
			if (elapsed.current < sceneInterval) {
				frame = requestAnimationFrame(tick);
				return;
			}
			elapsed.current = 0;
			setScene((scene) => ({ index: wrapScene(scene.index + 1), run: scene.run + 1, previous: scene.index }));
		}
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [playing, run]);

	function select(next) {
		const index = wrapScene(next);
		elapsed.current = 0;
		progress.current.style.setProperty("--elapsed", 0);
		setScene((scene) => ({ index, run: scene.run + 1, previous: index === scene.index ? null : scene.index }));
		return index;
	}

	return { index, previous, run, reduced, progress, select };
}

function vanishText(input, canvas) {
	const ctx = canvas?.getContext("2d", { willReadFrequently: true });
	if (!ctx || !input?.clientWidth) return () => {};
	const metrics = getComputedStyle(input);
	const rtl = metrics.direction === "rtl";
	const width = (canvas.width = input.clientWidth);
	const height = (canvas.height = input.clientHeight);
	canvas.style.left = input.offsetLeft + "px";
	canvas.style.top = input.offsetTop + "px";
	ctx.font = metrics.font;
	ctx.textBaseline = "middle";
	ctx.direction = metrics.direction;
	ctx.textAlign = rtl ? "right" : "left";
	ctx.fillStyle = metrics.color;
	ctx.fillText(input.value, rtl ? width - 2 : 2, height / 2);
	const data = ctx.getImageData(0, 0, width, height).data;
	const dots = [];
	for (let y = 0; y < height; y += 2) {
		for (let x = 0; x < width; x += 2) {
			if (data[(y * width + x) * 4 + 3] > 90) dots.push([x, y, ((x * 17 + y * 13) % 11) - 5]);
		}
	}
	const start = performance.now();
	let frame;
	function draw(now) {
		const progress = Math.min(1, (now - start) / 260);
		ctx.clearRect(0, 0, width, height);
		for (const [x, y, drift] of dots) {
			const phase = Math.max(0, Math.min(1, progress * 1.8 - ((rtl ? width - x : x) / width) * 0.8));
			ctx.globalAlpha = 1 - phase;
			ctx.fillRect(x - phase * drift * 2, y - phase * Math.abs(drift) * 2, 2, 2);
		}
		if (progress < 1) frame = requestAnimationFrame(draw);
	}
	frame = requestAnimationFrame(draw);
	return () => {
		cancelAnimationFrame(frame);
		ctx.clearRect(0, 0, width, height);
	};
}

function HeroSearch({ onFocusChange, onDropdownChange, onHoverChange }) {
	const { t } = useTranslation();
	const [category, setCategory] = useState("all");
	const [value, setValue] = useState("");
	const [placeholder, setPlaceholder] = useState(0);
	const [vanish, setVanish] = useState(false);
	const input = useRef(null);
	const particles = useRef(null);
	const cancelParticles = useRef(null);
	useEffect(() => () => cancelParticles.current?.(), []);
	const { openSearch } = useCustomerSearch();
	const reduced = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, () => false);

	useEffect(() => {
		if (reduced || value) return;
		const timer = setInterval(() => {
			if (!document.hidden) setPlaceholder((current) => (current + 1) % 3);
		}, 3000);
		return () => clearInterval(timer);
	}, [reduced, value]);

	return (
		<form
			className={styles.search}
			onSubmit={(event) => {
				event.preventDefault();
				if (!value.trim()) return;
				if (!reduced) {
					cancelParticles.current?.();
					cancelParticles.current = vanishText(input.current, particles.current);
					setVanish(true);
				}
				openSearch(event, { query: value, category });
			}}
			aria-label={t("customerHero.search")}
			onFocus={() => onFocusChange(true)}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) onFocusChange(false);
			}}
			onPointerEnter={(event) => {
				if (event.pointerType !== "touch") onHoverChange(true);
			}}
			onPointerLeave={() => onHoverChange(false)}
		>
			<Select.Root
				value={category}
				onValueChange={setCategory}
				onOpenChange={onDropdownChange}
			>
				<Select.Trigger
					className={styles.categoryTrigger}
					aria-label={t("customerHero.category") + ": " + t("customerHero.categories." + category)}
				>
					<Icon name={category} />
					<span>{t("customerHero.categories." + category)}</span>
					<Select.Icon className={styles.chevron}>
						<Icon name="chevron" />
					</Select.Icon>
				</Select.Trigger>
				<Select.Portal>
					<Select.Positioner
						className={styles.categoryPositioner}
						align="start"
						side="top"
						sideOffset={9}
						alignItemWithTrigger={false}
					>
						<Select.Popup className={styles.categoryPopup}>
							<Select.List>
								{categories.map((name) => (
									<Select.Item
										key={name}
										className={styles.categoryItem}
										value={name}
									>
										<Icon name={name} />
										<Select.ItemText>{t("customerHero.categories." + name)}</Select.ItemText>
										<Select.ItemIndicator className={styles.categoryCheck}>
											<Icon name="check" />
										</Select.ItemIndicator>
									</Select.Item>
								))}
							</Select.List>
						</Select.Popup>
					</Select.Positioner>
				</Select.Portal>
			</Select.Root>
			<label
				className={styles.searchField}
				data-vanish={vanish}
				onAnimationEnd={() => setVanish(false)}
			>
				<Icon name="search" />
				<input
					ref={input}
					type="search"
					aria-label={t("customerHero.search")}
					placeholder=""
					value={value}
					maxLength={100}
					onChange={(event) => setValue(event.target.value)}
					data-customer-search-trigger
				/>
				<canvas
					ref={particles}
					className={styles.searchParticles}
					aria-hidden="true"
				/>
				{!value && (
					<span
						aria-hidden="true"
						className={styles.rotatingPlaceholder}
						key={placeholder}
					>
						{t("customerSearch.prompts." + (reduced ? 0 : placeholder))}
					</span>
				)}
			</label>
			<CustomerButton
				variant="primary"
				icon={ArrowRight}
				directional
				className={styles.searchButton}
				type="submit"
			>
				{t("customerHero.search")}
			</CustomerButton>
		</form>
	);
}

function updateParallax(event) {
	if (event.pointerType !== "mouse" || prefersReducedMotion()) return;
	const hero = event.currentTarget;
	const bounds = hero.getBoundingClientRect();
	hero.style.setProperty("--pointer-x", (((event.clientX - bounds.left) / bounds.width) * 2 - 1).toFixed(3));
	hero.style.setProperty("--pointer-y", (((event.clientY - bounds.top) / bounds.height) * 2 - 1).toFixed(3));
}

function resetParallax(event) {
	event.currentTarget.style.removeProperty("--pointer-x");
	event.currentTarget.style.removeProperty("--pointer-y");
}

function SceneImages({ index, className, priority = false }) {
	return (
		<div
			className={className}
			aria-hidden="true"
		>
			{heroScenes.map((scene, number) => (
				<img
					key={scene.id}
					src={scene.image}
					alt=""
					data-active={number === index}
					draggable="false"
					fetchPriority={priority && number === 0 ? "high" : "auto"}
				/>
			))}
		</div>
	);
}

export function CustomerHero() {
	const { t } = useTranslation();
	const root = useRef(null);
	const [searchFocus, setSearchFocus] = useState(false);
	const [searchHover, setSearchHover] = useState(false);
	const [dropdown, setDropdown] = useState(false);
	const [railFocus, setRailFocus] = useState(false);
	const [railHover, setRailHover] = useState(false);
	const [drag, setDrag] = useState(false);
	const { searching } = useCustomerSearch();
	const playback = useScenePlayback(
		root,
		searching || searchFocus || searchHover || dropdown || railFocus || railHover || drag,
	);
	const { index, previous, run, reduced, progress, select } = playback;
	const scene = heroScenes[index];
	const prefix = "customerHero.scenes." + scene.id;
	const suggestions = t(prefix + ".suggestions", { returnObjects: true });
	const headline = scene.id === "product" ? "customerHero" : prefix;
	const outgoing = previous === null ? null : heroScenes[previous];
	const outgoingTitle = outgoing?.id === "product" ? "customerHero" : "customerHero.scenes." + outgoing?.id;

	return (
		<section
			ref={root}
			className={styles.hero}
			aria-label={t("customerHero.kicker")}
			style={{
				"--aspect": scene.aspect[0] / scene.aspect[1],
				"--title-stretch": scene.stretch * 0.82 + "%",
				"--scene-light": scene.light,
				"--subject-x": scene.subject[0],
				"--subject-y": scene.subject[1],
				"--subject-size": scene.subject[2],
			}}
			onPointerMove={updateParallax}
			onPointerLeave={resetParallax}
		>
			<SceneImages
				index={index}
				className={styles.backdrop}
				priority
			/>
			<div
				className={styles.ambient}
				aria-hidden="true"
			/>
			<SceneImages
				index={index}
				className={styles.nearPlane}
			/>
			<SceneImages
				index={index}
				className={styles.farPlane}
			/>
			<div
				className={styles.shade}
				aria-hidden="true"
			/>

			<div className={styles.story}>
				<div className={styles.copy}>
					<div className={styles.copyStack}>
						{outgoing && (
							<div
								key={run}
								className={styles.outgoingCopy}
								aria-hidden="true"
							>
								<div
									className={styles.outgoingTitle}
									style={{ fontStretch: outgoing.stretch * 0.82 + "%" }}
								>
									<span>{t(outgoingTitle + ".headlineStart")}</span>
									<span>{t(outgoingTitle + ".headlineEnd")}</span>
								</div>
								<p className={styles.lead}>{t(outgoingTitle + ".lead")}</p>
							</div>
						)}
						<div
							className={styles.sceneCopy}
							key={scene.id}
						>
							<h1>
								<span>{t(headline + ".headlineStart")}</span>{" "}
								<span>{t(headline + ".headlineEnd")}</span>
							</h1>
							<p className={styles.lead}>
								{t(scene.id === "product" ? "customerHero.lead" : prefix + ".lead")}
							</p>
						</div>
					</div>
					<CustomerButton
						leadingIcon={CalendarDays}
						icon={ArrowRight}
						directional
						iconFrame
						type="button"
						className={styles.plan}
						aria-disabled="true"
					>
						{t("customerHero.plan")}
					</CustomerButton>
				</div>

				<div className={styles.subject}>
					<div className={styles.camera}>
						<SceneImages
							index={index}
							className={styles.subjectPhoto}
						/>
						<div className={styles.frame}>
							<span
								className={styles.corners}
								aria-hidden="true"
							/>
							<span className={styles.ratio}>{scene.aspect.join(":")}</span>
						</div>
					</div>
				</div>
			</div>

			<div className={styles.dock}>
				<HeroSearch
					onFocusChange={setSearchFocus}
					onDropdownChange={setDropdown}
					onHoverChange={setSearchHover}
				/>
				<HeroFilmstrip
					index={index}
					onSelect={select}
					onFocusChange={setRailFocus}
					onDragChange={setDrag}
					onHoverChange={setRailHover}
				/>
				<div className={styles.railControls}>
					<div
						className={styles.railCount}
						dir="ltr"
						aria-label={t("customerHero.sceneCount", { current: index + 1, total: heroScenes.length })}
					>
						{String(index + 1).padStart(2, "0")} / {String(heroScenes.length).padStart(2, "0")}
					</div>
					<div
						ref={progress}
						className={styles.progress}
						aria-hidden="true"
						style={{ "--completion": index / heroScenes.length, "--segment": 1 / heroScenes.length }}
					>
						<span />
					</div>
				</div>
				<div
					className={styles.suggestions}
					aria-live={reduced ? "polite" : "off"}
					aria-atomic="true"
				>
					<span>{t("customerHero.suggestions")}</span>
					<ul>
						{suggestions.map((name) => (
							<li key={name}>{name}</li>
						))}
					</ul>
				</div>
			</div>
			<div
				className={styles.scrollMark}
				aria-hidden="true"
			/>
		</section>
	);
}
