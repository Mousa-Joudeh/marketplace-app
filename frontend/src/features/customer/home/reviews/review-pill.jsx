import { useLayoutEffect, useRef, useState } from "react";
import { animate } from "motion/react";
import { ArrowUpRight, Star, Volume2, VolumeX, X } from "lucide-react";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { reviewVariant } from "./marketplace-reviews.js";
import styles from "./reviews-discovery.module.css";

function transformFrom(source, target) {
	return (
		"translate(" +
		(source.left - target.left) +
		"px, " +
		(source.top - target.top) +
		"px) scale(" +
		source.width / target.width +
		", " +
		source.height / target.height +
		")"
	);
}

export function ReviewPill({ review, origin, reduced, label, language, onClose }) {
	const dialog = useRef(null);
	const panel = useRef(null);
	const video = useRef(null);
	const animation = useRef(null);
	const closing = useRef(false);
	const [selectedMedia, setSelectedMedia] = useState(0);
	const [muted, setMuted] = useState(true);
	const variant = reviewVariant(review);
	const attachment = review.media?.[selectedMedia];
	const date = review.date && new Date(review.date);
	const listing = review.listing;
	const publicListing =
		typeof listing?.href === "string" && /^\/(?:spaces|services|packages)\/[^/?#\\]+$/.test(listing.href);

	useLayoutEffect(() => {
		const element = dialog.current;
		const card = panel.current;
		element.showModal();
		if (!reduced) {
			animation.current = animate(
				card,
				{ transform: [transformFrom(origin.getBoundingClientRect(), card.getBoundingClientRect()), "none"] },
				{ duration: 0.48, ease: [0.22, 1, 0.36, 1] },
			);
		}
		return () => {
			animation.current?.stop();
			element.querySelector("video")?.pause();
			element.close();
		};
	}, [origin, reduced]);

	function close() {
		if (closing.current) return;
		closing.current = true;
		video.current?.pause();
		if (video.current) video.current.muted = true;
		animation.current?.stop();
		if (reduced) {
			onClose();
			return;
		}
		const card = panel.current;
		const target = card.getBoundingClientRect();
		const natural = {
			left: card.offsetLeft,
			top: card.offsetTop,
			width: card.offsetWidth,
			height: card.offsetHeight,
		};
		const from = transformFrom(target, natural);
		const to = transformFrom(origin.getBoundingClientRect(), natural);
		animation.current = animate(card, { transform: [from, to] }, { duration: 0.42, ease: [0.32, 0, 0.67, 0] });
		animation.current.then(onClose);
	}

	function changeMedia(index) {
		video.current?.pause();
		if (video.current) video.current.muted = true;
		setMuted(true);
		setSelectedMedia(index);
	}

	return (
		<dialog
			ref={dialog}
			className={styles.dialog}
			aria-label={label("expanded")}
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) close();
			}}
		>
			<article
				ref={panel}
				className={styles.pill}
				data-variant={variant}
			>
				<button
					type="button"
					className={styles.close}
					aria-label={label("close")}
					onClick={close}
				>
					<X
						size={20}
						aria-hidden="true"
					/>
				</button>
				{attachment && (
					<div className={styles.pillMedia}>
						{attachment.type === "video" ? (
							<>
								<video
									key={attachment.url}
									ref={video}
									src={attachment.url}
									poster={attachment.poster}
									muted
									playsInline
									autoPlay={!reduced}
									loop
									preload="metadata"
								/>
								<button
									type="button"
									className={styles.audio}
									aria-label={label(muted ? "unmute" : "mute")}
									onClick={() => {
										if (!video.current) return;
										video.current.muted = !muted;
										if (muted) video.current.play().catch(() => {});
										setMuted(!muted);
									}}
								>
									{muted ? (
										<VolumeX
											size={19}
											aria-hidden="true"
										/>
									) : (
										<Volume2
											size={19}
											aria-hidden="true"
										/>
									)}
								</button>
							</>
						) : (
							<img
								src={attachment.url}
								alt={attachment.alt ?? ""}
							/>
						)}
						{review.media.length > 1 && (
							<div className={styles.mediaPicker}>
								{review.media.map((item, index) => (
									<button
										key={item.url}
										type="button"
										aria-pressed={index === selectedMedia}
										aria-label={label("attachment", { number: index + 1 })}
										onClick={() => changeMedia(index)}
									>
										{index + 1}
									</button>
								))}
							</div>
						)}
					</div>
				)}
				<div className={styles.pillCopy}>
					<span
						className={styles.rating}
						aria-label={label("rating", { rating: review.rating })}
					>
						<Star
							size={16}
							fill="currentColor"
							aria-hidden="true"
						/>{" "}
						{review.rating}/5
					</span>
					<blockquote dir="auto">{review.comment}</blockquote>
					<div className={styles.attribution}>
						{!review.anonymous && review.avatar && (
							<img
								src={review.avatar}
								alt=""
							/>
						)}
						{review.anonymous ? (
							<strong>{label("anonymous")}</strong>
						) : (
							review.author && <strong>{review.author}</strong>
						)}
						{review.provider && <span>{review.provider}</span>}
						{date && !Number.isNaN(date.valueOf()) && (
							<time dateTime={date.toISOString()}>
								{new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(date)}
							</time>
						)}
						{review.verified && <span>{label("verified")}</span>}
					</div>
					{listing && (
						<div className={styles.listing}>
							{listing.cover && (
								<img
									src={listing.cover}
									alt=""
									loading="lazy"
								/>
							)}
							<span>{listing.name}</span>
							{publicListing && (
								<CustomerButton
									href={listing.href}
									icon={ArrowUpRight}
									directional
								>
									{label(listing.type)}
								</CustomerButton>
							)}
						</div>
					)}
				</div>
			</article>
		</dialog>
	);
}
