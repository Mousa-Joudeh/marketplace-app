import { useState } from "react";
import { Link } from "react-router";
import { bookingRoute } from "@/features/provider/bookings/utils/provider-booking-model.js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useProviderActivity, useWorkspaceAccessErrors } from "../hooks/use-provider-overview.js";
import { activityTypes, providerTimestamp } from "../utils/provider-overview-model.js";

export function ProviderActivityFeed({ accountId, period, appliedPeriod, onDenied }) {
	const [type, setType] = useState("");
	const [range, setRange] = useState("recent");
	const activity = useProviderActivity(accountId, {
		type,
		period: appliedPeriod === undefined ? (range === "period" ? period : null) : appliedPeriod,
	});
	const denied = useWorkspaceAccessErrors(onDenied, activity.error);
	const events =
		activity.data?.pages.flatMap((page) => page.data).filter((item) => Object.hasOwn(activityTypes, item.type)) ??
		[];
	const items = [...new Map(events.map((event) => [event.id, event])).values()];
	if (denied) return null;

	return (
		<Card className="gap-3 border shadow-none ring-0">
			<CardHeader>
				<CardTitle>
					<h2>Recent Activity</h2>
				</CardTitle>
				<CardDescription>Actions recorded for your Provider business.</CardDescription>
			</CardHeader>
			<CardContent
				className="flex flex-col gap-3"
				aria-busy={activity.isPending || activity.isFetchingNextPage}
			>
				<div className="flex flex-wrap gap-3">
					<label className="grid gap-1 text-xs">
						Event type
						<select
							value={type}
							onChange={(event) => setType(event.target.value)}
							className="bg-background rounded-md border px-2 py-2 text-sm"
						>
							<option value="">All events</option>
							{Object.entries(activityTypes).map(([value, label]) => (
								<option
									key={value}
									value={value}
								>
									{label}
								</option>
							))}
						</select>
					</label>
					{appliedPeriod === undefined && (
						<label className="grid gap-1 text-xs">
							Activity dates
							<select
								value={range}
								onChange={(event) => setRange(event.target.value)}
								className="bg-background rounded-md border px-2 py-2 text-sm"
							>
								<option value="recent">All dates</option>
								<option value="period">Reporting period</option>
							</select>
						</label>
					)}
				</div>
				{activity.isPending && (
					<div
						className="grid gap-2"
						role="status"
					>
						<span className="sr-only">Loading activity…</span>
						<Skeleton className="h-10" />
						<Skeleton className="h-10" />
					</div>
				)}
				{activity.isError && (
					<div
						role="alert"
						className="grid gap-2 text-sm"
					>
						<p>
							{activity.isFetchNextPageError
								? "Could not load more activity."
								: "Could not load activity."}
						</p>
						<Button
							size="sm"
							variant="outline"
							className="justify-self-start"
							onClick={() =>
								activity.isFetchNextPageError ? activity.fetchNextPage() : activity.refetch()
							}
						>
							Retry activity
						</Button>
					</div>
				)}
				{activity.isSuccess && !items.length && (
					<p className="text-muted-foreground text-sm">No activity for these filters.</p>
				)}
				{items.length > 0 && (
					<ul className="divide-y">
						{items.map(({ id, type: event, subject_id, occurred_at }) => {
							const route = ["provider.booking.accepted", "provider.booking.rejected"].includes(event)
								? bookingRoute(subject_id)
								: null;
							return (
								<li
									key={id}
									className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm"
								>
									<p className="font-medium">
										{activityTypes[event]}{" "}
										{route ? (
											<Link
												to={route}
												className="font-normal underline"
											>
												#{subject_id}
											</Link>
										) : (
											<span className="text-muted-foreground font-normal">#{subject_id}</span>
										)}
										{event === "provider.review.replied" && (
											<Link
												to="/provider/reviews"
												className="ml-2 font-normal underline"
											>
												Open Reviews
											</Link>
										)}
									</p>
									<time
										className="text-muted-foreground text-xs"
										dateTime={occurred_at}
									>
										{providerTimestamp(occurred_at)}
									</time>
								</li>
							);
						})}
					</ul>
				)}
				{activity.hasNextPage && !activity.isFetchNextPageError && (
					<Button
						size="sm"
						variant="outline"
						className="self-start"
						disabled={activity.isFetchingNextPage}
						onClick={() => activity.fetchNextPage()}
					>
						{activity.isFetchingNextPage ? "Loading…" : "Load more activity"}
					</Button>
				)}
			</CardContent>
		</Card>
	);
}
