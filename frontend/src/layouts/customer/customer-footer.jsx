import { useEffect, useRef } from "react";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import { useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useLenis } from "lenis/react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import logo from "../../assets/brand/capture-logo-dark-merged.svg";
import kineticLogo from "../../assets/brand/capture-footer-kinetic.svg?raw";
import { CustomerButton } from "../../components/customer/customer-button.jsx";
import { useCustomerSearch } from "../../features/customer/search/customer-search-provider.jsx";
import { footerColumns, providerRegistration } from "./customer-footer-links.js";
import styles from "./customer-footer.module.css";

export function CustomerFooter() {
	const { t } = useTranslation();
	const label = (key) => t("customerFooter." + key);
	const { openSearch } = useCustomerSearch();
	const lenis = useLenis();
	const reduced = useReducedMotion();
	const footer = useRef(null);
	const brand = useRef(null);
	const artwork = useRef(null);
	const { scrollYProgress } = useScroll({ target: footer, offset: ["start end", "end end"] });

	useEffect(() => {
		const region = brand.current;
		const svg = artwork.current?.querySelector("svg");
		if (!svg || reduced || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
		const bounds = svg.getBoundingClientRect();
		if (!bounds.width) return;
		const glyphs = [...svg.querySelectorAll("[data-glyph]")].map((node, index) => {
			const rect = node.getBoundingClientRect();
			return {
				node,
				path: node.querySelector("path"),
				box: node.getBBox(),
				center: (rect.left + rect.width / 2 - bounds.left) / bounds.width,
				weight: svg.querySelector("#capture-footer-weight-" + index + " feMorphology"),
				influence: 0,
			};
		});
		const totalWidth = glyphs.reduce((sum, glyph) => sum + glyph.box.width, 0);
		let pointer = null;
		let frame = 0;
		let previous = 0;

		function restore() {
			region.removeAttribute("data-kinetic");
			for (const glyph of glyphs) {
				glyph.node.removeAttribute("transform");
				glyph.path.removeAttribute("filter");
				glyph.weight.setAttribute("radius", "0");
				glyph.influence = 0;
			}
			previous = 0;
		}

		function draw(now) {
			const dt = previous ? Math.min(40, now - previous) : 16;
			previous = now;
			const smoothing = 1 - Math.exp(-dt / (pointer === null ? 105 : 86));
			const rect = svg.getBoundingClientRect();
			let moving = false;
			for (const glyph of glyphs) {
				const distance =
					pointer === null ? Infinity : Math.abs(pointer - (rect.left + rect.width * glyph.center));
				const target = Math.max(0, 1 - distance / Math.min(360, rect.width * 0.31)) ** 1.35;
				const remaining = target - glyph.influence;
				if (Math.abs(remaining) > 0.002) {
					moving = true;
					glyph.influence += remaining * smoothing;
				} else glyph.influence = target;
			}
			if (pointer === null && glyphs.every(({ influence }) => influence < 0.002)) {
				restore();
				frame = 0;
				return;
			}
			const mean = glyphs.reduce((sum, glyph) => sum + glyph.influence * glyph.box.width, 0) / totalWidth;
			let shift = 0;
			for (const [index, glyph] of glyphs.entries()) {
				const scale = 1 + (glyph.influence - mean) * 0.38;
				const offset = shift + glyph.box.x * (1 - scale);
				glyph.node.setAttribute("transform", "translate(" + offset + " 0) scale(" + scale + " 1)");
				if (glyph.influence > 0.01) {
					glyph.path.setAttribute("filter", "url(#capture-footer-weight-" + index + ")");
					glyph.weight.setAttribute("radius", (glyph.influence * (index === 0 ? 14 : 3.1)).toFixed(2));
				} else glyph.path.removeAttribute("filter");
				shift += glyph.box.width * (scale - 1);
			}
			region.setAttribute("data-kinetic", "");
			frame = moving ? requestAnimationFrame(draw) : 0;
			if (!frame) previous = 0;
		}

		function move(event) {
			if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
			pointer = event.clientX;
			if (!frame) frame = requestAnimationFrame(draw);
		}

		function leave() {
			pointer = null;
			if (!frame) frame = requestAnimationFrame(draw);
		}

		region.addEventListener("pointermove", move);
		region.addEventListener("pointerleave", leave);
		return () => {
			cancelAnimationFrame(frame);
			region.removeEventListener("pointermove", move);
			region.removeEventListener("pointerleave", leave);
			restore();
		};
	}, [reduced]);

	useMotionValueEvent(scrollYProgress, "change", (progress) => {
		const main = footer.current?.previousElementSibling;
		if (!main?.matches("main#customer-main") || reduced) return;
		const frame = Math.min(1, Math.max(0, (progress - 0.16) / 0.74));
		footer.current.style.setProperty("--footer-frame-progress", frame);
		footer.current.style.setProperty("--footer-label-progress", Math.min(1, Math.max(0, (progress - 0.03) / 0.34)));
		const depth = Math.max(0, 1 - Math.abs(progress - 0.65) / (progress < 0.65 ? 0.65 : 0.35));
		if (depth < 0.001) {
			main.removeAttribute("data-footer-reveal");
			return;
		}
		const scale = 1 + depth * 0.035;
		main.style.setProperty("--footer-main-scale", scale);
		main.style.setProperty("--footer-main-inset", 50 - 50 / scale + "%");
		main.style.setProperty("--footer-main-opacity", 1 - depth * 0.32);
		main.setAttribute("data-footer-reveal", "");
	});

	useEffect(() => {
		const main = footer.current?.previousElementSibling;
		return () => {
			if (!main?.matches("main#customer-main")) return;
			main.removeAttribute("data-footer-reveal");
			main.style.removeProperty("--footer-main-scale");
			main.style.removeProperty("--footer-main-opacity");
			main.style.removeProperty("--footer-main-inset");
		};
	}, [reduced]);

	function top(event) {
		const instant =
			reduced ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
			document.documentElement.classList.contains("reduce-motion");
		if (lenis && !instant) lenis.scrollTo(0);
		else window.scrollTo({ top: 0, behavior: instant ? "instant" : "smooth" });
		if (event.detail === 0) document.getElementById("customer-main")?.focus({ preventScroll: true });
	}

	return (
		<footer
			className={styles.footer}
			ref={footer}
		>
			<div className={styles.recruit}>
				<p>{label("recruit")}</p>
				<CustomerButton
					to={providerRegistration}
					icon={ArrowUpRight}
					directional
					className={styles.footerButton}
				>
					{label("becomeProvider")}
				</CustomerButton>
			</div>
			<nav
				className={styles.columns}
				aria-label={label("navigation")}
			>
				{footerColumns.map((column) => (
					<div key={column.label}>
						<h2>{label(column.label)}</h2>
						<ul>
							{column.items.map((item) => (
								<li key={item.label}>
									{item.category ? (
										<button
											type="button"
											className={styles.link}
											data-customer-search-trigger
											aria-haspopup="dialog"
											onClick={(event) =>
												openSearch(event, { category: item.category, query: "" })
											}
										>
											{label(item.label)}
										</button>
									) : item.to ? (
										<Link
											className={styles.link}
											to={item.to}
										>
											{label(item.label)}
										</Link>
									) : (
										<span
											className={styles.unavailable}
											aria-disabled="true"
										>
											{label(item.label)}
											<span className={styles.srOnly}> — {label("unavailable")}</span>
										</span>
									)}
								</li>
							))}
						</ul>
					</div>
				))}
			</nav>
			<div
				className={styles.brand}
				ref={brand}
			>
				<div className={styles.brandMotion}>
					<div className={styles.wordmark}>
						<img
							src={logo}
							alt="Capture"
							width="1132"
							height="281"
						/>
						<div
							className={styles.kinetic}
							ref={artwork}
							aria-hidden="true"
							dangerouslySetInnerHTML={{ __html: kineticLogo }}
						/>
					</div>
					<span
						className={styles.frame}
						aria-hidden="true"
					/>
				</div>
			</div>
			<div className={styles.bottom}>
				<span>{label("location")}</span>
				<small>{t("customerFooter.copyright", { year: new Date().getFullYear() })}</small>
				<button
					type="button"
					className={styles.link}
					onClick={top}
				>
					{label("backToTop")}{" "}
					<ArrowUp
						size={14}
						aria-hidden="true"
					/>
				</button>
			</div>
		</footer>
	);
}
