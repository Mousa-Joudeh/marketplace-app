import { Tabs } from "@base-ui/react/tabs";
import { useEffect, useState } from "react";
import { useLocation, useParams, Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowDownRight, Heart, Share2, ArrowUpRight } from "lucide-react";
import { providerPath, catalogPaths, listingKindForPath, listingPath } from "../../../config/customer-catalog.js";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { customerLoginPath } from "../../../app/router/guards/require-customer.jsx";
import { loadCatalogDetail } from "../catalog/catalog-api.js";
import { catalogCardFields } from "../catalog/catalog-types.js";
import { recordViewed } from "../catalog/recently-viewed.js";
import { useCatalogFavorites } from "../catalog/use-catalog-favorites.js";
import { ListingGallery } from "./listing-gallery.jsx";
import { ListingBooking } from "./listing-booking.jsx";
import { ListingReviews } from "./listing-reviews.jsx";
import { ListingRecommendations } from "./listing-recommendations.jsx";
import styles from "./listing-details.module.css";

function Actions({ item, favorites, t }) {
	const [message, setMessage] = useState("");
	const { id, title } = item;
	const saved = favorites.ids?.has(id);
	async function share() {
		const url = new URL(listingPath(item.type, item.slug), window.location.origin).href;
		try {
			if (navigator.share) await navigator.share({ title, url });
			else {
				await navigator.clipboard.writeText(url);
				setMessage(t("listing.copied"));
			}
		} catch (error) {
			if (error.name !== "AbortError") setMessage(url);
		}
	}
	return (
		<div className={styles.actions}>
			{favorites.guest ? (
				<Link
					to={customerLoginPath}
					aria-label={t("customerCatalog.signInToSave", { title })}
				>
					<Heart />
				</Link>
			) : (
				<button
					disabled={!favorites.ids || favorites.busy}
					aria-pressed={saved}
					aria-label={t("customerCatalog." + (saved ? "unsave" : "save"), { title })}
					onClick={() => favorites.toggle(id)}
				>
					<Heart fill={saved ? "currentColor" : "none"} />
				</button>
			)}
			<button
				onClick={share}
				aria-label={t("listing.share")}
			>
				<Share2 />
			</button>
			<small role="status">{favorites.error ? t("customerCatalog.favoriteError") : message}</small>
		</div>
	);
}

function Facts({ rows }) {
	return (
		<dl className={styles.facts}>
			{rows.map(([label, value]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>
						<bdi>{value}</bdi>
					</dd>
				</div>
			))}
		</dl>
	);
}

function Details({ item, language, t }) {
	const favorites = useCatalogFavorites(item.type);
	const fields = catalogCardFields(item.type, item, t, language);
	const facts = fields.filter((field) => field[2] !== "price");
	const prices = fields.filter((field) => field[2] === "price");
	const { details, provider, rating, booking_configuration: config } = item;
	const required = item.components.filter((c) => !c.optional);
	const rows = ["service_kind", "amenities", "house_rules", "deliverables", "scope_limits"].map((key) => [
		t("listing." + key),
		Array.isArray(details[key]) ? details[key].join(" · ") : details[key],
	]);
	const practical = [
		...facts.filter((field) => ["city", "location_mode"].includes(field[2])),

		[t("listing.delivery"), item.delivery_turnaround_days],
		[t("listing.revisions"), item.revision_limit],
		[t("listing.lead"), config.booking_lead_time_hours],
		[t("listing.buffer"), config.booking_buffer_minutes],
		[t("listing.minimum"), config.min_booking_minutes],
		[t("listing.maximum"), config.max_booking_minutes],
	];
	const visible = ([, value]) => value != null && value !== "";
	const tabs = [
		["about", item.description && <p className={styles.story}>{item.description}</p>],
		["specs", rows.some(visible) && <Facts rows={rows.filter(visible)} />],
		[
			"included",
			required.length > 0 && (
				<ul>
					{required.map((part, i) => {
						const path = listingPath(part.type, part.slug);
						return (
							<li key={i}>
								{path ? (
									<Link to={path}>
										{part.title} <ArrowUpRight size={16} />
									</Link>
								) : (
									part.title
								)}
								<span>
									{" "}
									× {part.quantity}
									{part.duration_minutes != null &&
										" · " + part.duration_minutes + " " + t("customerCatalog.fields.minutes")}
								</span>
							</li>
						);
					})}
				</ul>
			),
		],
		["practical", practical.some(visible) && <Facts rows={practical.filter(visible)} />],
	].filter(([, content]) => content);
	const props = { item, language, t };
	const canBook = config.supported_units.length > 0;
	const cta = (
		<CustomerButton
			href="#booking"
			variant="primary"
			icon={ArrowDownRight}
			directional
		>
			{t(canBook ? "listing.customize" : "listing.options")}
		</CustomerButton>
	);
	useEffect(() => {
		const previous = document.title;
		document.title = item.title + " | Capture";
		recordViewed(item.type, item.slug);
		return () => {
			document.title = previous;
		};
	}, [item.title, item.type, item.slug]);
	return (
		<div className={styles.page}>
			<nav className={styles.trail}>
				<Link to={catalogPaths[item.type]}>{t("customerSearch.categories." + item.type)}</Link> /{" "}
				<span>{item.title}</span>
			</nav>
			<header className={styles.hero}>
				<ListingGallery {...props} />
				<div className={styles.summary}>
					<div className={styles.top}>
						<span>{item.category.name}</span>
						<Actions {...{ item, favorites, t }} />
					</div>
					<h1>{item.title}</h1>
					<div className={styles.byline}>
						<a href="#reviews">
							{rating.count
								? "★ " +
									t("customerCatalog.rating", {
										count: rating.count,
										average: rating.average.toLocaleString(language, { maximumFractionDigits: 2 }),
									})
								: t("customerCatalog.unrated")}
						</a>
						<Link to={providerPath(provider.slug) ?? "#provider"}>
							{provider.display_name} <ArrowUpRight size={14} />
						</Link>
					</div>
					{item.description && <p className={styles.intro}>{item.description}</p>}
					<div className={styles.price}>
						{prices.map(([label, value]) => (
							<div key={label}>
								<strong>{value}</strong> {label}
							</div>
						))}
						{item.pricing.add_on_only && t("customerCatalog.addOn")}
					</div>
					{facts.length > 0 && (
						<>
							<h2>{t("listing.specs")}</h2>
							<Facts rows={facts} />
						</>
					)}
					<div className={styles.tools}>{cta}</div>
				</div>
			</header>
			{tabs.length > 0 && (
				<section className={styles.explore}>
					<Tabs.Root defaultValue={required.length ? "included" : rows.some(visible) ? "specs" : tabs[0][0]}>
						<Tabs.List
							className={styles.tabs}
							aria-label={t("listing.explore")}
						>
							{tabs.map(([key]) => (
								<Tabs.Tab
									key={key}
									value={key}
								>
									{t("listing." + key)}
								</Tabs.Tab>
							))}
							<Tabs.Indicator className={styles.indicator} />
						</Tabs.List>
						{tabs.map(([key, content]) => (
							<Tabs.Panel
								className={styles.panel}
								key={key}
								value={key}
							>
								{content}
							</Tabs.Panel>
						))}
					</Tabs.Root>
					{details.client_requirements && (
						<p className={styles.requirements}>
							<strong>{t("listing.client_requirements")}</strong> {details.client_requirements}
						</p>
					)}
				</section>
			)}
			<ListingBooking
				{...props}
				guest={favorites.guest}
			/>
			<ListingReviews {...props} />
			<section>
				<ListingRecommendations {...props} />
				<div className={styles.strip}>
					<strong>{item.title}</strong>
					{cta}
				</div>
			</section>
		</div>
	);
}

export function Component() {
	const { slug } = useParams();
	const kind = listingKindForPath(useLocation().pathname);
	const { t, i18n } = useTranslation();
	const language = i18n.resolvedLanguage === "ar" ? "ar" : "en";
	const path = listingPath(kind, slug);
	const result = useQuery({
		queryKey: ["listing-details", kind, slug, language],
		enabled: !!path,
		queryFn: ({ signal }) => loadCatalogDetail(kind, slug, language, signal),
		retry: false,
	});
	if (!path || result.isError) {
		const missing = !path || result.error?.status === 404;
		return (
			<div
				className={styles.state}
				role="alert"
			>
				<h1>
					{t(
						missing
							? "listing.missing"
							: result.error.status === 409
								? "listing.conflict"
								: "listing.error",
					)}
				</h1>
				{missing ? (
					<Link to={catalogPaths[kind] ?? "/"}>{t("customerSearch.categories." + kind)}</Link>
				) : (
					<CustomerButton onClick={() => result.refetch()}>{t("customerCatalog.retry")}</CustomerButton>
				)}
			</div>
		);
	}
	if (result.isPending)
		return (
			<div
				className={styles.state}
				role="status"
			>
				{t("customerCatalog.loading")}
			</div>
		);
	return (
		<Details
			key={path + language}
			item={result.data}
			language={language}
			t={t}
		/>
	);
}
