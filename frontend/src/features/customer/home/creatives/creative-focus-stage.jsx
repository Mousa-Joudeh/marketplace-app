import { Link } from "react-router";
import { providerPath } from "../../../../config/customer-catalog.js";
import { useEffect, useRef, useState } from "react";
import { loadCreativeWork } from "../../creatives/marketplace-creatives.js";
import styles from "./creatives-discovery.module.css";

function initials(name) {
	return name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((word) => Array.from(word)[0])
		.join("")
		.toLocaleUpperCase();
}

export function CreativeFocusStage({ items, reduced, label }) {
	const strip = useRef(null);
	const groups = useRef([]);
	const gesture = useRef(null);
	const pauseUntil = useRef(0);
	const [hovered, setHovered] = useState(null);
	const [focused, setFocused] = useState(null);
	const [covers, setCovers] = useState({});
	const [failedCovers, setFailedCovers] = useState({});
	const looping = !reduced && items.length > 1;
	const active = hovered ?? focused;

	useEffect(() => {
		const controller = new AbortController();
		const requested = new Set();
		const viewport = strip.current;
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					const slug = entry.target.dataset.creative;
					if (!entry.isIntersecting || requested.has(slug)) continue;
					requested.add(slug);
					loadCreativeWork(slug, controller.signal).then(
						(cover) => {
							if (cover && !controller.signal.aborted)
								setCovers((current) => ({ ...current, [slug]: cover }));
						},
						() => {},
					);
				}
			},
			{ root: viewport },
		);
		viewport.querySelectorAll("[data-creative]").forEach((card) => observer.observe(card));
		return () => {
			observer.disconnect();
			controller.abort();
		};
	}, [items, looping]);

	useEffect(() => {
		if (!looping) return;
		const viewport = strip.current;
		let frame;
		let visible = false;
		let previous = 0;
		let carry = 0;
		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
		});
		observer.observe(viewport);

		function advance(now) {
			const elapsed = Math.min(32, now - (previous || now));
			previous = now;
			if (
				visible &&
				!document.hidden &&
				!viewport.matches(":hover, :focus-within") &&
				!gesture.current &&
				now >= pauseUntil.current
			) {
				const direction = viewport.matches(":dir(rtl)") ? -1 : 1;
				const cycle = Math.abs(groups.current[1].offsetLeft - groups.current[0].offsetLeft);
				if (cycle > 0) {
					let position = viewport.scrollLeft * direction;
					while (position >= cycle) position -= cycle;
					if (position < 0) position += cycle;
					carry += elapsed * 0.032;
					const step = Math.floor(carry);
					carry -= step;
					viewport.scrollLeft = (position + step) * direction;
				}
			}
			frame = requestAnimationFrame(advance);
		}
		frame = requestAnimationFrame(advance);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [looping]);

	function hold() {
		pauseUntil.current = performance.now() + 900;
	}

	function onKeyDown(event) {
		if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
		const cards = [...groups.current[0].children];
		const index = cards.indexOf(event.target);
		const rtl = strip.current.matches(":dir(rtl)");
		const step = (event.key === "ArrowRight" ? 1 : -1) * (rtl ? -1 : 1);
		const next =
			event.key === "Home"
				? 0
				: event.key === "End"
					? cards.length - 1
					: index < 0
						? 0
						: (index + step + cards.length) % cards.length;
		event.preventDefault();
		const card = cards[next];
		card.focus({ preventScroll: true });
		card.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced ? "instant" : "smooth" });
	}

	function onPointerDown(event) {
		hold();
		if (event.pointerType === "mouse" && event.button === 0)
			gesture.current = { id: event.pointerId, x: event.clientX, scroll: event.currentTarget.scrollLeft };
	}

	function onPointerMove(event) {
		const drag = gesture.current;
		if (drag?.id !== event.pointerId || (!drag.active && Math.abs(event.clientX - drag.x) < 10)) return;
		if (!drag.active) {
			drag.active = true;
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		event.currentTarget.scrollLeft = drag.scroll - (event.clientX - drag.x);
	}

	function finish() {
		gesture.current = null;
		hold();
	}

	return (
		<div className={styles.stage}>
			<div
				ref={strip}
				className={styles.strip}
				role="region"
				aria-label={label("strip")}
				tabIndex={0}
				onKeyDown={onKeyDown}
				onWheel={hold}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={finish}
				onPointerCancel={finish}
				onLostPointerCapture={finish}
				onPointerLeave={() => {
					setHovered(null);
					finish();
				}}
			>
				{Array.from({ length: looping ? 3 : 1 }, (_, copy) => (
					<div
						key={copy}
						className={styles.group}
						aria-hidden={copy > 0 || undefined}
						ref={(node) => {
							groups.current[copy] = node;
						}}
					>
						{items.map((item, index) => {
							const cover = covers[item.slug];
							return (
								<Link
									to={providerPath(item.slug) ?? "/creatives"}
									draggable={false}
									key={item.slug}
									data-creative={item.slug}
									data-expanded={active === item.slug}
									className={styles.card}
									tabIndex={copy > 0 ? -1 : 0}
									onPointerEnter={(event) => {
										if (event.pointerType === "mouse") setHovered(item.slug);
									}}
									onFocus={() => setFocused(item.slug)}
									onBlur={() => setFocused(null)}
								>
									<div className={styles.image}>
										{cover && !failedCovers[item.slug] && (
											<img
												src={cover.url}
												alt=""
												loading="lazy"
												draggable={false}
												onError={() =>
													setFailedCovers((current) => ({ ...current, [item.slug]: true }))
												}
											/>
										)}
									</div>
									<span
										className={styles.index}
										aria-hidden="true"
									>
										{String(index + 1).padStart(2, "0")}
									</span>
									<div className={styles.meta}>
										<span
											className={styles.avatar}
											aria-hidden="true"
										>
											{initials(item.name)}
										</span>
										<div className={styles.identity}>
											<h3>{item.name}</h3>
											{item.city && <p>{item.city}</p>}
										</div>
									</div>
									{item.tagline && <p className={styles.tagline}>{item.tagline}</p>}
								</Link>
							);
						})}
					</div>
				))}
			</div>
		</div>
	);
}
