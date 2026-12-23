import { useRef, useState } from "react";
import { Heart, Image as ImageIcon, Star } from "lucide-react";
import { Link } from "react-router";
import { listingPath, providerPath } from "../../../config/customer-catalog.js";
import { CatalogCard } from "../catalog/catalog-card.jsx";
import { catalogCardFields } from "../catalog/catalog-types.js";
import { FavoriteNote } from "./favorite-note.jsx";
import styles from "./favorites.module.css";

function FavoriteImage({ item }) {
	const [broken, setBroken] = useState(false);
	const image = item.images[0];
	return (
		<div className={styles.thumbnail}>
			{image && !broken ? (
				<img
					src={image.url}
					alt=""
					loading="lazy"
					onError={() => setBroken(true)}
				/>
			) : (
				<ImageIcon
					size={25}
					aria-hidden="true"
				/>
			)}
		</div>
	);
}

function FavoriteListDetails({ item, type, language, t }) {
	const fields = catalogCardFields(type, item, t, language);
	const facts = fields.filter(([, , key]) => ["price", "city", "location_mode"].includes(key));
	const provider = item.provider;
	const path = providerPath(provider?.slug);
	const rating = item.rating?.average;
	const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
	return (
		<>
			<FavoriteImage
				key={item.images[0]?.url}
				item={item}
			/>
			<div className={styles.listBody}>
				{item.category?.name && (
					<p
						className={styles.muted}
						dir="auto"
					>
						{item.category.name}
					</p>
				)}
				<h2>
					<Link
						to={listingPath(type, item.slug)}
						dir="auto"
					>
						{item.title}
					</Link>
				</h2>
				{provider?.display_name && (
					<p dir="auto">{path ? <Link to={path}>{provider.display_name}</Link> : provider.display_name}</p>
				)}
				{(facts.length > 0 || Number.isFinite(rating)) && (
					<ul className={styles.facts}>
						{facts.map(([label, value, key]) => (
							<li key={key + label}>
								<bdi>{value}</bdi> <span>{label}</span>
							</li>
						))}
						{Number.isFinite(rating) && (
							<li aria-label={t("customerSaved.rating", { value: number.format(rating) })}>
								<Star
									size={15}
									aria-hidden="true"
								/>{" "}
								<bdi>{number.format(rating)}</bdi>
							</li>
						)}
					</ul>
				)}
			</div>
		</>
	);
}

export function FavoriteItem({ item, view, language, mutate, onRemoved, t }) {
	const [removing, setRemoving] = useState(false);
	const [removeFailed, setRemoveFailed] = useState(false);
	const [editing, setEditing] = useState(false);
	const action = useRef(null);
	const saved = (key, options) => t("customerSaved." + key, options);
	const listing = item.listing;
	const busy = removing || editing;

	async function remove() {
		if (action.current) return;
		action.current = "remove";
		setRemoveFailed(false);
		setRemoving(true);
		try {
			await mutate({ remove: true });
			onRemoved();
		} catch {
			setRemoveFailed(true);
		} finally {
			action.current = null;
			setRemoving(false);
		}
	}

	async function setNotes(notes) {
		if (action.current) throw new Error("Favorite update pending");
		action.current = "notes";
		setEditing(true);
		try {
			await mutate({ notes });
		} finally {
			action.current = null;
			setEditing(false);
		}
	}

	return (
		<li
			className={styles.item}
			data-view={view}
			data-available={Boolean(listing)}
		>
			{listing && view === "grid" && (
				<CatalogCard
					kind={item.type}
					item={listing}
					detailLink
					t={t}
					language={language}
					mediaClassName={styles.cardMedia}
					favorites={{ ids: new Set([item.listingId]), busy, toggle: remove }}
				/>
			)}
			{listing && view === "list" && (
				<FavoriteListDetails
					item={listing}
					type={item.type}
					language={language}
					t={t}
				/>
			)}
			{!listing && (
				<div className={styles.unavailable}>
					<p className={styles.muted}>{t("customerSearch.categories." + item.type)}</p>
					<h2>{saved("unavailable")}</h2>
					<p>{saved("unavailableHint")}</p>
				</div>
			)}
			<div className={styles.itemActions}>
				{listing && item.notes && (
					<p
						className={styles.notes}
						dir="auto"
					>
						{item.notes}
					</p>
				)}
				<div className={styles.actions}>
					{listing && (
						<FavoriteNote
							notes={item.notes}
							busy={removing}
							onSave={setNotes}
							t={saved}
							language={language}
						/>
					)}
					{(!listing || view === "list") && (
						<button
							type="button"
							className={styles.textButton}
							disabled={busy}
							aria-label={
								listing
									? t("customerCatalog.unsave", { title: listing.title })
									: saved("removeUnavailable")
							}
							onClick={() => void remove()}
						>
							<Heart
								size={16}
								aria-hidden="true"
							/>{" "}
							{saved("remove")}
						</button>
					)}
				</div>
				{removing && <p role="status">{saved("removing")}</p>}
				{removeFailed && <p role="alert">{saved("removeError")}</p>}
			</div>
		</li>
	);
}
