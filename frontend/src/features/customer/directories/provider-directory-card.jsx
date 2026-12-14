import { useId, useState } from "react";
import { ArrowRight, Image as ImageIcon, MapPin, Star } from "lucide-react";
import { Link, useInRouterContext } from "react-router";
import { providerPath, catalogKinds } from "../../../config/customer-catalog.js";
import { portfolioImages } from "./provider-directory-api.js";
import styles from "./provider-directory.module.css";

export function ProviderDirectoryCard({ provider, language, t }) {
	const path = useInRouterContext() && providerPath(provider.slug);
	const portfolio = useId();
	const [expanded, setExpanded] = useState(false);
	const [failedImages, setFailedImages] = useState([]);
	const images = portfolioImages(provider).filter((url) => !failedImages.includes(url));
	const canExpand = images.length > 1;
	const isOpen = canExpand && expanded;
	const number = new Intl.NumberFormat(language);
	const rating = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
	const name = provider.display_name;
	const specializations = Array.isArray(provider.specializations) ? provider.specializations : [];
	return (
		<article
			style={{ position: "relative" }}
			className={styles.card}
			data-provider-type={provider.type}
			onPointerEnter={(event) => {
				if (event.pointerType === "mouse" && canExpand) setExpanded(true);
			}}
			onPointerLeave={(event) => {
				if (event.pointerType === "mouse") setExpanded(false);
			}}
		>
			<div
				className={styles.frame}
				data-open={isOpen}
				data-images={images.length}
			>
				<div
					id={portfolio}
					className={styles.frames}
				>
					{images.length ? (
						images.map((url, index) => (
							<div
								key={url}
								className={styles.imageSlot}
								aria-hidden={index > 0 && !isOpen ? true : undefined}
							>
								<img
									src={url}
									alt={t("image", { number: number.format(index + 1), name: name || "" })}
									loading="lazy"
									decoding="async"
									onError={() => setFailedImages((failed) => [...failed, url])}
								/>
							</div>
						))
					) : (
						<div className={styles.noImage}>
							<ImageIcon
								aria-hidden="true"
								size={19}
							/>
							{t("noImage")}
						</div>
					)}
				</div>
				{canExpand && (
					<>
						<span
							className={styles.indicator}
							aria-hidden="true"
						>
							{t("portfolioCount", { count: number.format(images.length) })}
						</span>
						<button
							type="button"
							style={{ zIndex: 2 }}
							className={styles.aperture}
							aria-label={t("preview", { name: name || "" })}
							aria-expanded={isOpen}
							aria-controls={portfolio}
							onClick={() => setExpanded((open) => !open)}
							onKeyDown={(event) => {
								if (event.key === "Escape") setExpanded(false);
							}}
						>
							<ArrowRight
								aria-hidden="true"
								size={19}
							/>
						</button>
					</>
				)}
			</div>
			<div className={styles.cardBody}>
				<div className={styles.cardMeta}>
					<span className={styles.providerType}>{t(`type.${provider.type}`)}</span>
					{Number.isFinite(provider.rating?.average) && Number.isSafeInteger(provider.rating?.count) ? (
						<span
							className={styles.rating}
							role="img"
							aria-label={t("rating", {
								average: rating.format(provider.rating.average),
								count: number.format(provider.rating.count),
							})}
						>
							<Star
								aria-hidden="true"
								size={14}
							/>
							<bdi>{rating.format(provider.rating.average)}</bdi>
							<span className={styles.muted}>({number.format(provider.rating.count)})</span>
						</span>
					) : (
						provider.rating?.count === 0 && (
							<span className={styles.muted}>{t("reviewCount", { count: number.format(0) })}</span>
						)
					)}
				</div>
				{path && (
					<Link
						to={path}
						aria-label={name || provider.slug}
						style={{ position: "absolute", inset: 0, zIndex: 1, borderRadius: 8 }}
					/>
				)}
				{name && <h2 dir="auto">{name}</h2>}
				{provider.tagline && (
					<p
						className={styles.tagline}
						dir="auto"
					>
						{provider.tagline}
					</p>
				)}
				{provider.city && (
					<p className={styles.city}>
						<MapPin
							aria-hidden="true"
							size={14}
						/>
						<bdi>{provider.city}</bdi>
					</p>
				)}
				{specializations.length > 0 && (
					<ul
						className={styles.specializations}
						aria-label={t("specializations")}
					>
						{specializations.map(({ slug, name }) => (
							<li key={slug}>
								<bdi>{name}</bdi>
							</li>
						))}
					</ul>
				)}
				<ul
					className={styles.counts}
					aria-label={t("listings")}
				>
					{catalogKinds
						.filter((kind) => Number.isSafeInteger(provider.listing_counts?.[kind]))
						.map((kind) => (
							<li key={kind}>
								<strong>{number.format(provider.listing_counts[kind])}</strong> {t(`listing.${kind}`)}
							</li>
						))}
				</ul>
			</div>
		</article>
	);
}
