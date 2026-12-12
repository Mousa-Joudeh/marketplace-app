import { useState } from "react";
import { ArrowUpRight, Heart, Image as ImageIcon } from "lucide-react";
import styles from "./discovery-listing.module.css";

export function DiscoveryImage({ listing: item }) {
	const [broken, setBroken] = useState(false);
	return item.image && !broken ? (
		<img
			src={item.image.url}
			alt={item.image.alt_text || ""}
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

export function DiscoveryCard({ listing: item, active, onSelect, onPreview, favorite, fields, labels }) {
	return (
		<article className={styles.card}>
			<DiscoveryImage
				key={item.image?.url}
				listing={item}
			/>
			<button
				type="button"
				className={styles.select}
				aria-label={item.title}
				aria-pressed={active}
				tabIndex={active ? 0 : -1}
				onClick={(event) => (active ? onPreview(event, item) : onSelect())}
			/>
			<div className={styles.top}>
				<div>
					<strong>{item.title}</strong>
					{item.category && <small>{item.category}</small>}
				</div>
				{active && (
					<button
						type="button"
						data-gallery-action
						className={styles.pill}
						aria-label={favorite ? (favorite.saved ? labels.unsave : labels.save) : labels.view}
						aria-pressed={favorite?.saved}
						disabled={favorite?.busy}
						onClick={(event) => (favorite ? favorite.toggle(item.id) : onPreview(event, item))}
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
						<span>{favorite ? (favorite.saved ? labels.saved : labels.save) : labels.view}</span>
					</button>
				)}
			</div>
			{fields.length > 0 && (
				<dl className={styles.strip}>
					{fields.map(([label, value]) => (
						<div key={label}>
							<dd>{value}</dd>
							<dt>{label}</dt>
						</div>
					))}
				</dl>
			)}
		</article>
	);
}
