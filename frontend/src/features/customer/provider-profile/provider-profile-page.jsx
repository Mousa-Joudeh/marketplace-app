import { useState } from "react";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowDownRight, Share2 } from "lucide-react";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { providerPath } from "../../../config/customer-catalog.js";
import { loadProfile } from "./provider-profile-api.js";
import { ProviderPortfolio } from "./provider-portfolio.jsx";
import { ProviderOfferings } from "./provider-offerings.jsx";
import { ProviderReviews } from "./provider-reviews.jsx";
import styles from "./provider-profile.module.css";

function Identity({ profile, t, language, explore }) {
	const [notice, setNotice] = useState("");
	const number = new Intl.NumberFormat(language);
	async function share() {
		const url = new URL(providerPath(profile.slug), location.origin).href;
		setNotice("");
		if (navigator.share) {
			try {
				await navigator.share({ title: profile.display_name, url });
				return;
			} catch (error) {
				if (error.name === "AbortError") return;
			}
		}
		try {
			await navigator.clipboard.writeText(url);
			setNotice(t("canvas.copied"));
		} catch {
			setNotice(url);
		}
	}
	return (
		<header className={styles.identity}>
			<div className={styles.meta}>
				<strong>{t("canvas." + (profile.type ?? "neutral"))}</strong>
				<bdi>{[profile.district, profile.city].filter(Boolean).join(", ")}</bdi>
			</div>
			<h1 dir="auto">{profile.display_name || profile.slug}</h1>
			{profile.tagline && <h2 dir="auto">{profile.tagline}</h2>}
			{profile.bio && <p dir="auto">{profile.bio}</p>}
			<div className={styles.tags}>
				{profile.categories.map((c) => (
					<bdi key={c.id}>{c.name}</bdi>
				))}
				{profile.categories_has_more && "…"}
			</div>
			<a href="#reviews">
				{profile.rating.average != null && "★ " + number.format(profile.rating.average) + " · "}
				{t("providerDirectory.reviewCount", { count: number.format(profile.rating.count) })}
			</a>
			<div className={styles.row}>
				{explore}
				<CustomerButton
					icon={Share2}
					onClick={share}
				>
					{t("canvas.share")}
				</CustomerButton>
			</div>
			{notice && <output>{notice}</output>}
		</header>
	);
}
export function Component() {
	const { slug } = useParams();
	const { t, i18n } = useTranslation();
	const language = i18n.resolvedLanguage === "ar" ? "ar" : "en";
	const path = providerPath(slug);
	const { data, error, refetch } = useQuery({
		queryKey: ["public-provider", slug],
		queryFn: ({ signal }) => loadProfile(slug, signal),
		enabled: !!path,
		retry: false,
	});
	const missing = !path || [403, 404].includes(error?.status);
	const title = data?.display_name || t(missing ? "canvas.missing" : "canvas.neutral");
	const available = data && Object.values(data.listing_counts).some((count) => count > 0);
	const explore = available && (
		<CustomerButton
			variant="primary"
			href="#offerings"
			icon={ArrowDownRight}
			directional
		>
			{t("canvas.explore")}
		</CustomerButton>
	);
	return (
		<div
			key={slug}
			className={styles.page}
			data-type={data?.type}
		>
			<title>{title + " | Capture"}</title>
			{missing ? (
				<h1>{t("canvas.missing")}</h1>
			) : error ? (
				<p role="alert">
					{t("listing.error")}{" "}
					<CustomerButton onClick={() => refetch()}>{t("customerCatalog.retry")}</CustomerButton>
				</p>
			) : !data ? (
				<p role="status">{t("customerCatalog.loading")}</p>
			) : (
				<>
					<ProviderPortfolio
						slug={slug}
						t={t}
					>
						<Identity
							profile={data}
							explore={explore}
							t={t}
							language={language}
						/>
					</ProviderPortfolio>
					{available ? (
						<ProviderOfferings
							profile={data}
							t={t}
							language={language}
						/>
					) : (
						<p>{t("canvas.emptyOffers")}</p>
					)}
					<ProviderReviews
						slug={slug}
						t={t}
						language={language}
					/>
					{available && (
						<div className={styles.closing}>
							<h2>{t("canvas.close", { name: data.display_name })}</h2>
							{explore}
						</div>
					)}
				</>
			)}
		</div>
	);
}
