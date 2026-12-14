import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowUpRight, Play } from "lucide-react";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { loadWork } from "./provider-profile-api.js";
import { WorkViewer } from "./provider-work-viewer.jsx";
import styles from "./provider-profile.module.css";

function useWork(slug, type) {
	return useInfiniteQuery({
		queryKey: ["provider-work", slug, type],
		initialPageParam: 1,
		queryFn: ({ pageParam, signal }) => loadWork(slug, type, pageParam, signal),
		getNextPageParam: (page) => page.next,
		retry: false,
		staleTime: 60000,
	});
}
export function ProviderPortfolio({ slug, t, children }) {
	const [type, setType] = useState("");
	const [selection, select] = useState(null);
	const [failed, setFailed] = useState([]);
	const all = useWork(slug, "");
	const query = useWork(slug, type);
	const usable = (item) => item.media_url && !failed.includes(item.id);
	const images = all.data?.pages[0].items.filter((item) => item.media_type === "image" && usable(item)) ?? [];
	const hero = images.find((item) => item.is_featured) ?? images[0];
	const items = (query.data?.pages.flatMap((page) => page.items) ?? [])
		.filter((item) => type || item.id !== hero?.id)
		.sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
	function tile(item) {
		const video = item.media_type === "video";
		return (
			<button
				key={item.id}
				className={styles.tile}
				disabled={!usable(item)}
				onClick={(event) => select({ item, trigger: event.currentTarget })}
			>
				{!usable(item) ? (
					<span>{t("canvas.unavailable")}</span>
				) : video ? (
					<Play aria-label={t("canvas.video")} />
				) : (
					<img
						src={item.media_url}
						alt=""
						loading={item === hero ? "eager" : "lazy"}
						onError={() => setFailed((ids) => [...ids, item.id])}
					/>
				)}
				<span className={styles.caption}>
					<strong dir="auto">{item.title || t("canvas.work")}</strong>
					{item.description && <span dir="auto">{item.description}</span>}
					<ArrowUpRight aria-hidden />
				</span>
			</button>
		);
	}
	return (
		<>
			<div
				className={styles.hero}
				data-art={!!hero || all.isPending}
			>
				{children}
				{all.isPending && (
					<div
						className={styles.tile}
						aria-hidden="true"
					/>
				)}
				{hero && tile(hero)}
			</div>
			<section className={styles.work}>
				<div className={styles.bar}>
					<h2>{t("canvas.work")}</h2>
					<div className={styles.row}>
						{["", "image", "video"].map((value) => (
							<button
								key={value}
								aria-pressed={value === type}
								onClick={() => setType(value)}
							>
								{t(value ? "canvas." + value : "canvas.all")}
							</button>
						))}
					</div>
				</div>
				<div className={styles.grid}>{items.map(tile)}</div>
				<div role="status">
					{query.isFetching ? (
						t("customerCatalog.loading")
					) : query.isError ? (
						<>
							<span>{t("listing.error")}</span>{" "}
							<CustomerButton
								onClick={() => (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
							>
								{t("customerCatalog.retry")}
							</CustomerButton>
						</>
					) : query.hasNextPage ? (
						<CustomerButton onClick={() => query.fetchNextPage()}>{t("canvas.more")}</CustomerButton>
					) : !items.length && (!hero || type) ? (
						t("canvas.empty")
					) : null}
				</div>
			</section>
			{selection && (
				<WorkViewer
					{...selection}
					t={t}
					onClose={() => select(null)}
				/>
			)}
		</>
	);
}
