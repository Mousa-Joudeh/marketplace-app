import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SpaceCard } from "../../spaces/space-card.jsx";
import { SpaceDetails } from "../../spaces/space-details.jsx";
import styles from "./spaces-discovery.module.css";

export function galleryDistance(position, active, count) {
	const difference = position - active;
	return Math.abs(difference) > count / 2 ? difference - Math.sign(difference) * count : difference;
}

function wrap(index, count) {
	return (index + count) % count;
}

export function SpacesGallery({ spaces, onPreview, favorites }) {
	const { t } = useTranslation();
	const [index, setIndex] = useState(0);
	const [offset, setOffset] = useState(0);
	const drag = useRef(null);
	const wheel = useRef({ time: -Infinity, amount: 0, consumed: false });
	const ignoreClick = useRef(false);
	const count = spaces.length;
	const stage = useRef(null);

	function step(direction) {
		setIndex((active) => wrap(active + direction, count));
	}

	function direction() {
		return stage.current.matches(":dir(rtl)") ? -1 : 1;
	}

	function onWheel(event) {
		if (count <= 1 || event.ctrlKey || drag.current?.active || event.target.closest("[data-gallery-action]"))
			return;
		const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
		const delta = horizontal ? event.deltaX * direction() : event.deltaY;
		if (!delta) return;
		const previous = wheel.current;
		const now = performance.now();
		const same = now - previous.time < 175 && Math.sign(previous.amount) === Math.sign(delta);
		const amount =
			(same ? previous.amount : 0) + delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1);
		const consumed = same && previous.consumed;
		const change = !consumed && Math.abs(amount) >= 70;
		wheel.current = { time: now, amount, consumed: consumed || change };
		if (change) step(Math.sign(amount));
	}

	function onPointerDown(event) {
		if (count <= 1 || event.button !== 0 || !event.isPrimary || event.target.closest("[data-gallery-action]"))
			return;
		ignoreClick.current = false;
		drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
	}

	function onPointerMove(event) {
		const gesture = drag.current;
		if (!gesture || event.pointerId !== gesture.id) return;
		const delta = event.clientX - gesture.x;
		if (!gesture.active) {
			if (Math.abs(delta) < 10 || Math.abs(delta) < Math.abs(event.clientY - gesture.y)) return;
			gesture.active = true;
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		setOffset(
			Math.max(-1.3, Math.min(1.3, (delta * direction()) / Math.min(320, stage.current.clientWidth * 0.62))),
		);
	}

	function finish(event) {
		const gesture = drag.current;
		if (!gesture || event.pointerId !== gesture.id) return;
		drag.current = null;
		setOffset(0);
		if (!gesture.active) return;
		ignoreClick.current = true;
		const delta = event.clientX - gesture.x;
		if (event.type === "pointerup" && Math.abs(delta) >= 32) step(-Math.sign(delta) * direction());
	}

	function onKeyDown(event) {
		if (event.target.closest("[data-gallery-action]") || count <= 1) return;
		if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
		event.preventDefault();
		if (event.key === "Home") setIndex(0);
		else if (event.key === "End") setIndex(count - 1);
		else step((event.key === "ArrowRight" ? 1 : -1) * direction());
		stage.current.focus({ preventScroll: true });
	}

	return (
		<div
			className={styles.gallery}
			data-single={count === 1}
		>
			<div
				ref={stage}
				className={styles.stage}
				role="group"
				aria-label={t("spacesDiscovery.gallery")}
				tabIndex={0}
				data-dragging={offset !== 0}
				onKeyDown={onKeyDown}
				onWheel={onWheel}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={finish}
				onPointerCancel={finish}
				onLostPointerCapture={(event) => {
					if (event.target === event.currentTarget) finish(event);
				}}
				onPointerLeave={(event) => {
					if (!drag.current?.active) finish(event);
				}}
				onClickCapture={(event) => {
					if (ignoreClick.current && event.detail !== 0 && !event.target.closest("[data-gallery-action]")) {
						event.preventDefault();
						event.stopPropagation();
						ignoreClick.current = false;
					}
				}}
			>
				{spaces.map((space, position) => {
					const distance = galleryDistance(position, index, count) + offset;
					const depth = Math.abs(distance);
					const active = position === index;
					return (
						<div
							key={space.id}
							className={styles.tile}
							data-active={active}
							aria-hidden={depth >= 3.2 && !active}
							style={{
								"--distance": distance,
								"--curve": Math.min(47, depth * depth * 8) + "px",
								"--yaw": Math.sign(distance) * Math.min(24, depth * depth * 4) + "deg",
								"--height-scale": Math.max(0.68, 1 - depth * depth * 0.035),
								opacity: depth >= 3.2 ? 0 : 1,
								zIndex: 10 - Math.round(depth * 2),
								pointerEvents: depth >= 3.2 ? "none" : undefined,
							}}
						>
							<SpaceCard
								space={space}
								active={active}
								onSelect={() => setIndex(position)}
								onPreview={onPreview}
								favorite={
									favorites.ids
										? {
												saved: favorites.ids.has(space.id),
												busy: favorites.busy !== null,
												toggle: favorites.toggle,
											}
										: null
								}
							/>
						</div>
					);
				})}
			</div>
			<div className={styles.reveal}>
				<div
					key={spaces[index].id}
					className={styles.revealContent}
				>
					<SpaceDetails
						space={spaces[index]}
						onPreview={onPreview}
					/>
				</div>
			</div>
			<div className={styles.controls}>
				<button
					type="button"
					disabled={count <= 1}
					aria-label={t("spacesDiscovery.previous")}
					onClick={() => step(-1)}
				>
					<ChevronLeft aria-hidden="true" />
				</button>
				<div
					className={styles.progress}
					role="progressbar"
					aria-label={t("spacesDiscovery.position")}
					aria-valuemin={1}
					aria-valuemax={count}
					aria-valuenow={index + 1}
					style={{ "--position": (count > 1 ? index / (count - 1) : 0) * 100 + "%" }}
				>
					<span />
				</div>
				<span
					className={styles.counter}
					dir="ltr"
				>
					{String(index + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
				</span>
				<button
					type="button"
					disabled={count <= 1}
					aria-label={t("spacesDiscovery.next")}
					onClick={() => step(1)}
				>
					<ChevronRight aria-hidden="true" />
				</button>
			</div>
		</div>
	);
}
