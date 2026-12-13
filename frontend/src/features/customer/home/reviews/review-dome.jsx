import { useRef, useState } from "react";
import { Pause, Play, Star } from "lucide-react";
import { domePositions, useReviewDome } from "./use-review-dome.js";
import styles from "./reviews-discovery.module.css";

export function ReviewDome({ reviews, label, reduced, expanded, onSelect }) {
	const stage = useRef(null);
	const sphere = useRef(null);
	const buttons = useRef([]);
	const [index, setIndex] = useState(0);
	const [paused, setPaused] = useState(false);
	const positions = domePositions(reviews.length);
	const dome = useReviewDome(stage, sphere, reduced, paused, expanded);

	function onKeyDown(event) {
		if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
		event.preventDefault();
		const rtl = stage.current.matches(":dir(rtl)") ? -1 : 1;
		const columns = Math.max(4, Math.ceil(reviews.length / 4));
		const step = { ArrowLeft: -rtl, ArrowRight: rtl, ArrowUp: -columns, ArrowDown: columns }[event.key];
		const next =
			event.key === "Home"
				? 0
				: event.key === "End"
					? reviews.length - 1
					: (index + step + reviews.length * 2) % reviews.length;
		dome.face(positions[next]);
		setIndex(next);
		buttons.current[next]?.focus({ preventScroll: true });
	}

	return (
		<div
			ref={stage}
			className={styles.dome}
			role="group"
			aria-label={label("gallery")}
			onPointerDown={dome.onPointerDown}
			onPointerMove={dome.onPointerMove}
			onPointerUp={dome.finish}
			onPointerCancel={dome.finish}
			onLostPointerCapture={dome.finish}
			onPointerLeave={dome.finish}
			onFocus={() => dome.setFocused(true)}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) dome.setFocused(false);
			}}
		>
			<div
				ref={sphere}
				className={styles.sphere}
				onKeyDown={onKeyDown}
			>
				{reviews.map((review, position) => {
					const angle = positions[position];
					const media = review.media?.[0];
					return (
						<button
							type="button"
							key={review.id}
							ref={(node) => {
								buttons.current[position] = node;
							}}
							tabIndex={index === position ? 0 : -1}
							className={styles.tile}
							data-review-tile
							data-tone={position % 5}
							style={{ "--tile-yaw": angle.yaw + "deg", "--tile-pitch": angle.pitch + "deg" }}
							aria-label={label("open", { number: position + 1, rating: review.rating })}
							onClick={(event) => {
								if (event.detail && dome.suppressClick.current) return;
								setIndex(position);
								onSelect(review, event.currentTarget);
							}}
						>
							{media?.type === "photo" && (
								<img
									src={media.url}
									alt=""
									loading="lazy"
									draggable={false}
								/>
							)}
							{media?.type === "video" && (
								<video
									src={media.url}
									poster={media.poster}
									muted
									loop
									playsInline
									preload="none"
									data-dome-video={angle.yaw}
									aria-hidden="true"
								/>
							)}
							<div className={styles.tileCopy}>
								<span>
									<Star
										size={13}
										fill="currentColor"
										aria-hidden="true"
									/>{" "}
									{review.rating}/5
								</span>
								<p dir="auto">{review.comment}</p>
							</div>
						</button>
					);
				})}
			</div>
			{!reduced && (
				<button
					type="button"
					className={styles.pause}
					aria-label={label(paused ? "play" : "pause")}
					onClick={() => setPaused(!paused)}
				>
					{paused ? (
						<Play
							size={16}
							aria-hidden="true"
						/>
					) : (
						<Pause
							size={16}
							aria-hidden="true"
						/>
					)}
				</button>
			)}
		</div>
	);
}
