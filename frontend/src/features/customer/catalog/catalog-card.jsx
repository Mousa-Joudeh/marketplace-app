import { listingPath, providerPath } from "../../../config/customer-catalog.js";
import { useId, useState } from "react";
import {
	ArrowUpRight,
	Boxes,
	Camera,
	ChevronLeft,
	ChevronRight,
	Clapperboard,
	Clock3,
	Focus,
	Heart,
	MapPin,
	Maximize2,
	Mic,
	PanelTopClose,
	Star,
	Truck,
	UsersRound,
	Video,
} from "lucide-react";
import { Link } from "react-router";
import { customerLoginPath } from "../../../app/router/guards/require-customer.jsx";
import { DiscoveryImage } from "../home/discovery/discovery-card.jsx";
import { catalogCardFields } from "./catalog-types.js";
import styles from "./catalog.module.css";

const fieldIcons = {
	city: MapPin,
	location_mode: Truck,
	capacity: UsersRound,
	participants: UsersRound,
	area: Maximize2,
	duration: Clock3,
	components: Boxes,
};
const categoryIcons = { spaces: Camera, services: Clapperboard, packages: Boxes };

function CatalogGallery({ images, title, language, focused, t, mediaClassName }) {
	const [{ index, direction }, setFrame] = useState({ index: 0, direction: 0 });
	const total = images.length;
	const active = index % (total || 1);
	const step = (change) =>
		setFrame((frame) => ({ index: (frame.index + change + total) % total, direction: change }));
	const number = new Intl.NumberFormat(language, { minimumIntegerDigits: 2 });
	return (
		<div className={mediaClassName ? styles.media + " " + mediaClassName : styles.media}>
			<div
				className={styles.frameImage}
				key={images[active]?.url}
				data-direction={direction}
			>
				<DiscoveryImage listing={{ image: images[active] }} />
			</div>
			<span
				className={styles.viewfinder}
				aria-hidden="true"
			/>
			<span
				className={styles.focusTag}
				aria-hidden="true"
			>
				<i />
				{t("customerCatalog.focusLabel")}
			</span>
			{total > 1 && (
				<div
					className={styles.gallery}
					inert={!focused}
					onKeyDown={(event) => {
						if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
						event.preventDefault();
						step((event.key === "ArrowRight") === (language !== "ar") ? 1 : -1);
					}}
				>
					<button
						type="button"
						aria-label={t("customerCatalog.previousImage", { title })}
						onClick={() => step(-1)}
					>
						<ChevronLeft
							aria-hidden="true"
							size={20}
							strokeWidth={1.8}
						/>
					</button>
					<button
						type="button"
						aria-label={t("customerCatalog.nextImage", { title })}
						onClick={() => step(1)}
					>
						<ChevronRight
							aria-hidden="true"
							size={20}
							strokeWidth={1.8}
						/>
					</button>
				</div>
			)}
			{total > 0 && (
				<span
					role={focused ? "status" : undefined}
					className={styles.position}
					aria-hidden={!focused}
					aria-label={t("customerCatalog.imagePosition", { current: active + 1, total })}
				>
					{number.format(active + 1) + " / " + number.format(total)}
				</span>
			)}
		</div>
	);
}

function CatalogFavorite({ id, title, favorites, t }) {
	const saved = favorites.ids?.has(id) ?? false;
	if (favorites.guest)
		return (
			<Link
				className={styles.favorite}
				to={customerLoginPath}
				aria-label={t("customerCatalog.signInToSave", { title })}
			>
				<Heart
					size={19}
					strokeWidth={1.8}
					aria-hidden="true"
				/>
			</Link>
		);
	return (
		<button
			className={styles.favorite}
			type="button"
			aria-label={t("customerCatalog." + (saved ? "unsave" : "save"), { title })}
			aria-pressed={favorites.ids ? saved : undefined}
			disabled={!favorites.ids || favorites.busy}
			onClick={() => favorites.toggle(id)}
		>
			<Heart
				size={19}
				strokeWidth={1.8}
				fill={saved ? "currentColor" : "none"}
				aria-hidden="true"
			/>
		</button>
	);
}

function Rating({ rating, language, t }) {
	const { average, count } = rating ?? {};
	if (!Number.isFinite(average) || average < 1 || average > 5 || !Number.isSafeInteger(count) || count < 1)
		return null;
	const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
	return (
		<span className={styles.rating}>
			<Star
				size={15}
				strokeWidth={1.8}
				aria-hidden="true"
			/>
			{t("customerCatalog.rating", { average: number.format(average), count: number.format(count) })}
		</span>
	);
}

export function CatalogCard({ kind, item, language, favorites, onPreview, detailLink = false, t, mediaClassName }) {
	const detailId = useId();
	const [hovered, setHovered] = useState(false);
	const [pin, setPin] = useState(null);
	const focused = pin ?? hovered;
	const fields = catalogCardFields(kind, item, t, language);
	const prices = fields.filter(([, , key]) => key === "price");
	const facts = fields.filter(([, , key]) => key !== "price");
	const place = facts.find(([, , key]) => key === "city" || key === "location_mode");
	const category = item.category?.name;
	const CategoryIcon = /podcast|بودكاست/i.test(category ?? "")
		? Mic
		: /video|فيديو/i.test(category ?? "")
			? Video
			: categoryIcons[kind];
	const FocusIcon = focused ? PanelTopClose : Focus;
	const addOn = kind === "services" && item.pricing?.add_on_only === true;
	const preview = detailLink
		? { to: listingPath(kind, item.slug) }
		: { type: "button", onClick: (event) => onPreview?.(event, item) };
	const DetailsAction = detailLink ? Link : "button";
	return (
		<article
			className={styles.card}
			data-focused={focused}
			onPointerEnter={(event) => {
				if (event.pointerType === "mouse") setHovered(true);
			}}
			onPointerLeave={(event) => {
				if (event.pointerType !== "mouse") return;
				setHovered(false);
				if (pin === false) setPin(null);
			}}
		>
			<CatalogGallery
				mediaClassName={mediaClassName}
				key={item.images.map((asset) => asset.url).join("|")}
				images={item.images}
				title={item.title}
				language={language}
				focused={focused}
				t={t}
			/>
			<button
				className={styles.focusToggle}
				type="button"
				aria-expanded={focused}
				aria-controls={detailId}
				aria-label={t("customerCatalog." + (focused ? "closeFocus" : "openFocus"), { title: item.title })}
				onClick={() => setPin(focused ? (hovered ? false : null) : true)}
			>
				<FocusIcon
					aria-hidden="true"
					size={19}
					strokeWidth={1.8}
				/>
				{!focused && (
					<span
						className={styles.focusHint}
						aria-hidden="true"
					>
						{t("customerCatalog.cardDetails")}
					</span>
				)}
			</button>
			<CatalogFavorite
				id={item.id}
				title={item.title}
				favorites={favorites}
				t={t}
			/>
			<div
				className={styles.essentials}
				inert={focused}
			>
				{category && (
					<p className={styles.category}>
						<CategoryIcon
							size={15}
							strokeWidth={1.75}
							aria-hidden="true"
						/>
						{category}
					</p>
				)}
				<h2>
					<DetailsAction
						className={styles.cardTitle}
						{...preview}
					>
						{item.title}
					</DetailsAction>
				</h2>
				<div className={styles.coverFacts}>
					{place && (
						<span>
							{place[2] === "city" ? (
								<MapPin
									size={15}
									aria-hidden="true"
								/>
							) : (
								<Truck
									size={15}
									aria-hidden="true"
								/>
							)}
							{place[1]}
						</span>
					)}
					{addOn && <span className={styles.addOn}>{t("customerCatalog.addOn")}</span>}
				</div>
				<div className={styles.coverPrice}>
					{prices.map(([unit, price]) => (
						<span key={unit}>
							<strong>{price}</strong> <small>{unit}</small>
						</span>
					))}
					<Rating
						rating={item.rating}
						language={language}
						t={t}
					/>
				</div>
			</div>
			<div
				className={styles.focusDetails}
				id={detailId}
				inert={!focused}
			>
				<h2>{item.title}</h2>
				{item.provider?.display_name && (
					<p className={styles.provider}>
						{providerPath(item.provider.slug) ? (
							<Link to={providerPath(item.provider.slug)}>{item.provider.display_name}</Link>
						) : (
							item.provider.display_name
						)}
					</p>
				)}
				{facts.length > 0 && (
					<ul className={styles.facts}>
						{facts.map(([label, value, key]) => {
							const Icon = fieldIcons[key];
							return (
								<li key={key}>
									<Icon
										size={15}
										strokeWidth={1.75}
										aria-hidden="true"
									/>
									<span>
										{label} · {value}
									</span>
								</li>
							);
						})}
					</ul>
				)}
				{addOn && <p className={styles.addOn}>{t("customerCatalog.addOn")}</p>}
				<DetailsAction
					className={styles.detailsAction}
					{...preview}
				>
					{t("customerCatalog.detailsAction")}{" "}
					<ArrowUpRight
						size={17}
						strokeWidth={1.8}
						aria-hidden="true"
					/>
				</DetailsAction>
			</div>
		</article>
	);
}
