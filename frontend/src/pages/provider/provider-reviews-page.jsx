import { useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { RecordPagination } from "@/components/data-display/record-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingRoute } from "@/features/provider/bookings/utils/provider-booking-model.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerTimestamp } from "@/features/provider/overview/utils/provider-overview-model.js";
import { providerReporting } from "@/features/provider/reporting/api/provider-reporting.api.js";
import { ProviderReportPeriod } from "@/features/provider/reporting/components/provider-report-period.jsx";
import { ProviderReviewReply } from "@/features/provider/reporting/components/provider-review-reply.jsx";
import {
	periodFilters,
	reportPeriod,
	reviewFilters,
	reviewReplyEligible,
	reviewSorts,
} from "@/features/provider/reporting/utils/provider-reporting-model.js";
import { providerPagination, providerPath } from "@/features/provider/shared/provider-workspace.api.js";

function ReviewSummary({ data }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Rating summary</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="grid gap-4 sm:grid-cols-2">
				<div>
					<p className="text-xl font-semibold tabular-nums">
						{data.average_rating == null ? "No average rating" : data.average_rating + " / 5"}
					</p>
					<p className="text-muted-foreground text-sm">{data.count.toLocaleString()} published reviews</p>
				</div>
				<ul
					aria-label="Rating distribution"
					className="grid gap-1 text-sm"
				>
					{[...data.distribution].reverse().map(({ rating, count }) => (
						<li
							key={rating}
							className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-2"
						>
							<span>
								{rating} {rating === 1 ? "star" : "stars"}
							</span>
							<meter
								className="accent-primary w-full"
								value={count}
								max={Math.max(data.count, 1)}
								aria-label={rating + "-star reviews"}
							/>
							<span className="text-right tabular-nums">{count}</span>
						</li>
					))}
				</ul>
			</CardContent>
		</Card>
	);
}

export function Component() {
	const { user, onDenied } = useOutletContext();
	const [blockedReplies, setBlockedReplies] = useState(() => new Set());
	const [params, setParams] = useSearchParams();
	const client = useQueryClient();
	const range = reportPeriod(params, true);
	const filters = reviewFilters(params, range.period);
	const summaryFilters = { ...periodFilters(range.period), rating: filters.rating };
	const key = workspaceKey(user.id);
	const summary = useQuery({
		queryKey: [...key, "reviews", "summary", summaryFilters],
		queryFn: async ({ signal }) => (await providerReporting.reviewSummary(summaryFilters, signal)).data,
		gcTime: 0,
	});
	const list = useQuery({
		queryKey: [...key, "reviews", "list", filters],
		queryFn: ({ signal }) => providerReporting.reviews(filters, signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, summary.error, list.error);
	if (denied) return null;

	function change(values) {
		setParams(providerPath("", { ...filters, page: 1, ...values }).slice(1));
	}

	function refresh() {
		for (const prefix of [["reviews", "list"], ["queue"], ["alerts"], ["activity"]]) {
			void client.invalidateQueries({ queryKey: [...key, ...prefix] });
		}
	}

	function blockReply(id) {
		setBlockedReplies((ids) => new Set(ids).add(id));
	}

	async function recheckReply(id) {
		const fresh = await list.refetch();
		const eligible = fresh.isSuccess && reviewReplyEligible(fresh.data, id);
		if (eligible) {
			setBlockedReplies((ids) => {
				const next = new Set(ids);
				next.delete(id);
				return next;
			});
		}
		return eligible;
	}

	const rows = list.data?.data ?? [];
	const meta = list.data && providerPagination(list.data.meta);
	return (
		<div className="mx-auto grid max-w-screen-xl min-w-0 gap-6">
			<PageHeading
				title="Reviews"
				description="Track published ratings and reply to customer feedback."
			/>
			<div className="flex flex-wrap items-start gap-3">
				<ProviderReportPeriod
					{...range}
					optional
					onChange={(next) => change({ from: "", until: "", ...periodFilters(next) })}
				/>
				<label className="grid gap-1 text-xs">
					Rating
					<select
						className="bg-background rounded-md border p-2 text-sm"
						value={filters.rating}
						onChange={(event) => change({ rating: event.target.value })}
					>
						<option value="">All ratings</option>
						{[5, 4, 3, 2, 1].map((rating) => (
							<option
								key={rating}
								value={rating}
							>
								{rating} {rating === 1 ? "star" : "stars"}
							</option>
						))}
					</select>
				</label>
				<label className="grid gap-1 text-xs">
					Sort by
					<select
						className="bg-background rounded-md border p-2 text-sm"
						value={filters.sort}
						onChange={(event) => change({ sort: event.target.value })}
					>
						{reviewSorts.map(([value, label]) => (
							<option
								key={value}
								value={value}
							>
								{label}
							</option>
						))}
					</select>
				</label>
			</div>
			{[
				[summary, "rating summary"],
				[list, "reviews"],
			].map(([query, label]) =>
				query.isPending ? (
					<Skeleton
						key={label}
						className="h-32"
						role="status"
						aria-label={"Loading " + label}
					/>
				) : query.isError ? (
					<div
						key={label}
						role="alert"
						className="flex flex-wrap items-center gap-2 text-sm"
					>
						<p>Could not load {label}.</p>
						<Button
							type="button"
							size="sm"
							variant="outline"
							onClick={() => query.refetch()}
						>
							Retry {label}
						</Button>
					</div>
				) : null,
			)}
			{summary.isSuccess && <ReviewSummary data={summary.data} />}
			{list.data && (
				<section
					aria-label="Published reviews"
					className="grid gap-3"
				>
					{rows.map((review) => {
						const destination = bookingRoute(review.booking_id);
						return (
							<Card key={user.id + ":" + review.id}>
								<CardHeader>
									<CardTitle>
										<h2 className="break-words">{review.title || "Customer review"}</h2>
									</CardTitle>
									<div className="text-muted-foreground flex flex-wrap gap-x-3 text-sm">
										<span>{review.rating} / 5</span>
										{review.is_anonymous && <span>Anonymous</span>}
										<time dateTime={review.created_at}>{providerTimestamp(review.created_at)}</time>
										{destination && (
											<Link
												to={destination}
												className="underline"
											>
												Booking #{review.booking_id}
											</Link>
										)}
									</div>
								</CardHeader>
								<CardContent className="flex flex-col gap-3">
									{review.comment && (
										<p className="text-sm break-words whitespace-pre-wrap">{review.comment}</p>
									)}
									<ProviderReviewReply
										review={review}
										blocked={blockedReplies.has(review.id)}
										listUnverified={!list.isFetchedAfterMount || list.isError}
										onDenied={onDenied}
										onRefresh={refresh}
										onBlock={blockReply}
										onRecheck={recheckReply}
									/>
								</CardContent>
							</Card>
						);
					})}
					{!rows.length && (
						<p className="text-muted-foreground text-sm">
							No published reviews on this page for these filters.
						</p>
					)}
					{meta.total > 0 && (
						<RecordPagination
							records={{ ...meta, last_page: Math.min(meta.last_page, 10000) }}
							onPage={(page) => change({ page })}
						/>
					)}
				</section>
			)}
		</div>
	);
}
