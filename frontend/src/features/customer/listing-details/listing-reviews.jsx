import { Link } from "react-router";
import { providerPath } from "../../../config/customer-catalog.js";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getReviews } from "./listing-details-api.js";
import styles from "./listing-details.module.css";

export function ListingReviews({ item, t, language }) {
	return (
		<ReviewList
			item={item}
			t={t}
			language={language}
			queryKey={["listing-reviews", item.type, item.slug]}
			load={(rating, page, signal) => getReviews(item, rating, page, signal)}
		/>
	);
}
export function ReviewList({ item, t, language, queryKey, load, heading }) {
	const [rating, setRating] = useState(0);
	const [page, setPage] = useState(1);
	const { data, error, refetch } = useQuery({
		queryKey: [...queryKey, rating, page],
		queryFn: ({ signal }) => load(rating, page, signal),
		retry: false,
	});
	function filter(value) {
		setRating(value);
		setPage(1);
	}
	return (
		<section
			className={styles.split}
			id="reviews"
			tabIndex={-1}
		>
			<div>
				{item && (
					<div
						className={styles.provider}
						id="provider"
						tabIndex={-1}
					>
						<span aria-hidden="true">{Array.from(item.provider.display_name || "")[0]}</span>
						<div>
							<small>{t("listing.provider")}</small>
							<h3>
								{providerPath(item.provider.slug) ? (
									<Link to={providerPath(item.provider.slug)}>{item.provider.display_name}</Link>
								) : (
									item.provider.display_name
								)}
							</h3>
						</div>
					</div>
				)}
				{data?.summary.count > 0 && (
					<div className={styles.ratings}>
						<button
							aria-pressed={!rating}
							onClick={() => filter(0)}
						>
							<strong>{data.summary.average}</strong>
							<span>
								{t("listing.all")} ({data.summary.count})
							</span>
						</button>
						{data.summary.distribution
							.slice()
							.reverse()
							.map((bucket) => (
								<button
									key={bucket.rating}
									aria-pressed={rating === bucket.rating}
									onClick={() => filter(bucket.rating)}
								>
									{bucket.rating} ★{" "}
									<progress
										max={data.summary.count || 1}
										value={bucket.count}
									/>
									{bucket.count}
								</button>
							))}
					</div>
				)}
			</div>
			<div aria-live="polite">
				<h2>{heading ?? t("listing.reviews")}</h2>
				{error ? (
					<button onClick={() => refetch()}>
						{t("listing.error")} · {t("customerCatalog.retry")}
					</button>
				) : !data ? (
					t("customerCatalog.loading")
				) : !data.data.length ? (
					t(data.summary.count ? "listing.none" : item ? "listing.noReviews" : "canvas.noReviews")
				) : (
					data.data.map((review) => (
						<article
							key={review.id}
							className={styles.review}
						>
							<small>
								★ {review.rating}{" "}
								{review.reviewed_at && new Date(review.reviewed_at).toLocaleDateString(language)}
							</small>
							{review.title && <h3>{review.title}</h3>}
							<p>{review.comment}</p>
							{review.provider_reply && (
								<blockquote>
									<strong>{t("listing.reply")}</strong>
									<p>{review.provider_reply}</p>
								</blockquote>
							)}
						</article>
					))
				)}
				{data?.last_page > 1 && (
					<div className={styles.row}>
						<button
							disabled={page <= 1}
							onClick={() => setPage(page - 1)}
						>
							{t("customerCatalog.previous")}
						</button>
						{page} / {data.last_page}
						<button
							disabled={page >= Math.min(1000, data.last_page)}
							onClick={() => setPage(page + 1)}
						>
							{t("customerCatalog.next")}
						</button>
					</div>
				)}
			</div>
		</section>
	);
}
