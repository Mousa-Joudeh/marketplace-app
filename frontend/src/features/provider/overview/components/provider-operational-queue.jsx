import { Badge } from "@/components/ui/badge";
import { Link } from "react-router";
import { queueBookingRoute } from "@/features/provider/bookings/utils/provider-booking-model.js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { providerTimestamp, queueTypes } from "../utils/provider-overview-model.js";

export function ProviderQueueItems({ items, emptyMessage }) {
	const visible = items.filter(({ type }) => Object.hasOwn(queueTypes, type));
	if (!visible.length) return <p className="text-muted-foreground text-sm">{emptyMessage}</p>;

	return (
		<ul className="divide-y">
			{visible.map(({ type, subject_id, booking_id, occurred_or_due_at }) => {
				const time = providerTimestamp(occurred_or_due_at);
				const route = queueBookingRoute(type, booking_id);
				return (
					<li
						key={type + ":" + subject_id}
						className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 py-2.5"
					>
						<div className="min-w-0">
							<p className="text-sm font-medium">{queueTypes[type]}</p>
							<p className="text-muted-foreground text-xs">
								{route ? (
									<Link
										to={route}
										className="underline"
									>
										Booking #{booking_id}
									</Link>
								) : type === "unanswered_review" ? (
									<>
										Review #{subject_id}
										{" · "}
										<Link
											to="/provider/reviews"
											className="underline"
										>
											Open Reviews
										</Link>
									</>
								) : (
									"Booking #" + booking_id
								)}
							</p>
						</div>
						{type === "delivery_overdue" && <Badge variant="destructive">Overdue</Badge>}
						{time && (
							<time
								className="text-muted-foreground w-full text-xs"
								dateTime={occurred_or_due_at}
							>
								{time}
							</time>
						)}
					</li>
				);
			})}
		</ul>
	);
}

export function ProviderOperationalQueue({ query }) {
	const items = query.data?.data ?? [];
	return (
		<Card className="min-w-0 gap-3 border shadow-none ring-0">
			<CardHeader>
				<CardTitle>
					<h2>Smart Operational Queue</h2>
				</CardTitle>
				<CardDescription>Prioritized work that needs your attention.</CardDescription>
			</CardHeader>
			<CardContent aria-busy={query.isPending}>
				{query.isPending && (
					<div
						className="grid gap-2"
						role="status"
					>
						<span className="sr-only">Loading operational queue…</span>
						<Skeleton className="h-12" />
						<Skeleton className="h-12" />
						<Skeleton className="h-12" />
					</div>
				)}
				{query.isError && (
					<div
						role="alert"
						className="grid gap-2 text-sm"
					>
						<p>Could not load the operational queue.</p>
						<Button
							size="sm"
							variant="outline"
							className="justify-self-start"
							onClick={() => query.refetch()}
						>
							Retry queue
						</Button>
					</div>
				)}
				{query.isSuccess && (
					<>
						{items.length === 25 && (
							<p className="text-muted-foreground text-xs">Showing the first 25 priority items.</p>
						)}
						<div className="max-h-96 overflow-y-auto overscroll-contain">
							<ProviderQueueItems
								items={items}
								emptyMessage="Nothing needs your attention right now."
							/>
						</div>
					</>
				)}
			</CardContent>
		</Card>
	);
}
