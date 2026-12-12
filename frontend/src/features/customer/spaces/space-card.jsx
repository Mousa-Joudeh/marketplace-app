import { useState } from "react";
import { ArrowUpRight, Heart, Image as ImageIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import styles from "./space-card.module.css";

export function SpaceImage({ space }) {
	const [broken, setBroken] = useState(false);
	return space.image && !broken ? (
		<img
			src={space.image.url}
			alt={space.image.alt_text || ""}
			draggable="false"
			loading="lazy"
			onError={() => setBroken(true)}
		/>
	) : (
		<div
			className={styles.placeholder}
			aria-hidden="true"
		>
			<ImageIcon
				size={26}
				strokeWidth={1.2}
			/>
		</div>
	);
}

export function spacePrice(value, language) {
	return new Intl.NumberFormat(language === "ar" ? "ar-JO" : "en-JO", {
		style: "currency",
		currency: "JOD",
		maximumFractionDigits: 2,
	}).format(value);
}

export function SpaceCard({ space, active, onSelect, onPreview, favorite }) {
	const { t, i18n } = useTranslation();
	const rate = space.hourly ?? space.daily;
	const fields = [
		[space.hourly === null ? "daily" : "hourly", rate === null ? null : spacePrice(rate, i18n.resolvedLanguage)],
		["capacity", space.capacity],
		["location", space.location],
	].filter(([, value]) => value !== null && value !== "");
	return (
		<article className={styles.card}>
			<SpaceImage
				key={space.image?.url}
				space={space}
			/>
			<button
				type="button"
				className={styles.select}
				aria-label={space.title}
				aria-pressed={active}
				tabIndex={active ? 0 : -1}
				onClick={(event) => (active ? onPreview(event, space) : onSelect())}
			/>
			<div className={styles.top}>
				<div>
					<strong>{space.title}</strong>
					{space.category && <small>{space.category}</small>}
				</div>
				{active && (
					<button
						type="button"
						data-gallery-action
						className={styles.pill}
						aria-label={
							favorite
								? t(favorite.saved ? "spacesDiscovery.unsave" : "spacesDiscovery.save")
								: t("spacesDiscovery.viewSpace")
						}
						aria-pressed={favorite?.saved}
						disabled={favorite?.busy}
						onClick={(event) => (favorite ? favorite.toggle(space.id) : onPreview(event, space))}
					>
						{favorite ? (
							<Heart
								size={16}
								fill={favorite.saved ? "currentColor" : "none"}
								aria-hidden="true"
							/>
						) : (
							<ArrowUpRight
								size={16}
								aria-hidden="true"
							/>
						)}
						<span>
							{t(
								favorite
									? favorite.saved
										? "spacesDiscovery.saved"
										: "spacesDiscovery.save"
									: "spacesDiscovery.viewSpace",
							)}
						</span>
					</button>
				)}
			</div>
			{fields.length > 0 && (
				<dl className={styles.strip}>
					{fields.map(([label, value]) => (
						<div key={label}>
							<dd>{value}</dd>
							<dt>{t("spacesDiscovery." + label)}</dt>
						</div>
					))}
				</dl>
			)}
		</article>
	);
}
