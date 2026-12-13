import { Tabs } from "@base-ui/react/tabs";
import styles from "./listing-details.module.css";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { listingPath } from "../../../config/customer-catalog.js";
import { CatalogCard } from "../catalog/catalog-card.jsx";
import { loadCatalog } from "../catalog/catalog-api.js";
import { useCatalogFavorites } from "../catalog/use-catalog-favorites.js";
import catalog from "../catalog/catalog.module.css";

function useRelated(item, language, associated) {
	const kind = associated ? "packages" : item.type;

	return useQuery({
		enabled: !associated || item.type !== "packages",
		queryKey: ["listing-related", kind, item.type, item.slug, language, associated],
		queryFn: async ({ signal }) => {
			const filters = associated
				? [{ [item.type === "spaces" ? "included_space" : "included_service"]: item.slug }]
				: [{ category: item.category.slug }, { provider: item.provider.slug }];
			const matches = new Map();
			for (const filter of filters) {
				if (!Object.values(filter)[0]) continue;
				const query = new URLSearchParams({ lang: language, per_page: 4, ...filter });
				const { listings } = await loadCatalog(kind, query, signal);
				for (const listing of listings) {
					if (kind !== item.type || listing.slug !== item.slug) matches.set(listing.id, listing);
				}
				if (matches.size >= 3) break;
			}
			return Array.from(matches.values()).slice(0, 3);
		},
	});
}
function RelatedCards({ kind, entries, t, language }) {
	const navigate = useNavigate();
	const favorites = useCatalogFavorites(kind);
	return (
		<>
			{favorites.error && <p role="alert">{t("customerCatalog.favoriteError")}</p>}
			<div
				className={catalog.grid + " " + styles.cards}
				style={{ "--count": entries.length }}
			>
				{entries.map((entry) => (
					<CatalogCard
						key={entry.id}
						item={entry}
						{...{ kind, language, t, favorites }}
						onPreview={() => navigate(listingPath(kind, entry.slug))}
					/>
				))}
			</div>
		</>
	);
}
export function ListingRecommendations({ item, language, t }) {
	const related = useRelated(item, language, false);
	const packages = useRelated(item, language, true);
	const groups = [
		["related", item.type, related],
		["associated", "packages", packages],
	].filter(([, , result]) => result.data?.length);
	const failed = [related, packages].find((result) => result.isError);
	return (
		<>
			{groups.length > 0 && (
				<Tabs.Root
					key={groups.map(([key]) => key).join()}
					defaultValue={groups[0][0]}
				>
					<div className={styles.discover}>
						<h2>{t("listing.more")}</h2>
						{groups.length > 1 ? (
							<Tabs.List
								className={styles.tabs}
								aria-label={t("listing.more")}
							>
								{groups.map(([key]) => (
									<Tabs.Tab
										key={key}
										value={key}
									>
										{t("listing." + key)}
									</Tabs.Tab>
								))}
								<Tabs.Indicator className={styles.indicator} />
							</Tabs.List>
						) : (
							<span>{t("listing." + groups[0][0])}</span>
						)}
					</div>
					{groups.map(([key, kind, result]) => (
						<Tabs.Panel
							key={key}
							value={key}
						>
							<RelatedCards
								entries={result.data}
								{...{ kind, t, language }}
							/>
						</Tabs.Panel>
					))}
				</Tabs.Root>
			)}
			{failed && (
				<button onClick={() => failed.refetch()}>
					{t("listing.error")} · {t("customerCatalog.retry")}
				</button>
			)}
		</>
	);
}
