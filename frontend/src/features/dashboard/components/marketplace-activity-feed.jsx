import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import { Clock01Icon } from "@hugeicons/core-free-icons";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { adminPages } from "@/config/admin-navigation";
import { activityCursorPath, activityPagePath, readMarketplaceActivity } from "../api/activity.api";
import { overviewDestination } from "../api/overview.api";
import { ActivityFeedFilters } from "./activity-feed-filters";

const eventTitles = {
	"user.registered": "User registered",
	"account.suspended": "Account suspended",
	"account.reactivated": "Account reactivated",
	"provider.approved": "Provider approved",
	"provider.rejected": "Provider rejected",
	"catalog.published": "Listing published",
	"catalog.hidden": "Listing hidden",
	"category.created": "Category created",
	"category.status_changed": "Category status changed",
	"category.deleted": "Category deleted",
	"review.status_changed": "Review status changed",
};
const subjectLabels = {
	users: "User",
	providers: "Provider",
	categories: "Category",
	spaces: "Space",
	services: "Service",
	packages: "Package",
	reviews: "Review",
};
const eventTypes = Object.entries(eventTitles);
const subjectTypes = Object.entries(subjectLabels);
const warningEvents = new Set(["account.suspended", "provider.rejected", "catalog.hidden", "category.deleted"]);
const positiveEvents = new Set([
	"user.registered",
	"account.reactivated",
	"provider.approved",
	"catalog.published",
	"category.created",
]);
const dayFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "Asia/Amman" });
const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });
const utcFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
const refreshInterval = 60_000;
const previewPath = activityPagePath({ per_page: 5, sort: "newest" });

function relativeTime(date, now) {
	const delta = (date.getTime() - now) / 1000;
	const seconds = Math.abs(delta);
	if (seconds < 60) return relativeFormat.format(Math.round(delta), "second");
	if (seconds < 3600) return relativeFormat.format(Math.round(delta / 60), "minute");
	if (seconds < 86_400) return relativeFormat.format(Math.round(delta / 3600), "hour");
	return relativeFormat.format(Math.round(delta / 86_400), "day");
}

function ActivityTimeline({ events, now, resolveDestination, detailed }) {
	const groups = [];
	for (const event of events) {
		const date = new Date(event.occurred_at);
		const day = dayFormat.format(date);
		if (groups.at(-1)?.day !== day) groups.push({ day, events: [] });
		groups.at(-1).events.push({ event, date });
	}

	return groups.map(({ day, events: group }) => (
		<div
			key={day}
			className="space-y-1"
		>
			<p className="text-muted-foreground text-xs font-medium">{day}</p>
			<ol aria-label={day}>
				{group.map(({ event, date }) => {
					const title = eventTitles[event.event_type] ?? event.event_type;
					const record = `${subjectLabels[event.subject_type] ?? "Record"} #${event.subject_id}`;
					const destination = overviewDestination(event.destination, resolveDestination);
					const icon = adminPages[event.subject_type]?.icon ?? Clock01Icon;
					const tone = warningEvents.has(event.event_type)
						? "bg-destructive/10 text-destructive"
						: positiveEvents.has(event.event_type)
							? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
							: "bg-muted text-muted-foreground";
					return (
						<li
							key={event.id}
							className="not-last:before:border-border relative flex items-start gap-2.5 py-1.5 not-last:before:absolute not-last:before:top-6 not-last:before:-bottom-3 not-last:before:left-3 not-last:before:border-l"
						>
							<span
								className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ${tone}`}
							>
								<HugeiconsIcon
									icon={icon}
									size={13}
									aria-hidden="true"
								/>
							</span>
							<div className="min-w-0 flex-1">
								<p className="text-sm leading-tight font-medium">{title}</p>
								<div className="text-muted-foreground flex flex-wrap items-baseline gap-x-2 text-xs">
									{destination ? (
										<Link
											to={destination}
											className="underline-offset-2 hover:underline"
										>
											{record}
										</Link>
									) : (
										<span>{record}</span>
									)}
									<time
										dateTime={event.occurred_at}
										title={timeFormat.format(date) + " · Asia/Amman"}
										className="whitespace-nowrap tabular-nums"
									>
										{relativeTime(date, now)}
									</time>
								</div>
								{detailed && event.metadata?.from && event.metadata?.to && (
									<p className="text-muted-foreground text-xs">
										{event.metadata.from} → {event.metadata.to}
									</p>
								)}
							</div>
						</li>
					);
				})}
			</ol>
		</div>
	));
}

function FeedState({ query, children }) {
	if (query.isPending) {
		return (
			<div role="status">
				<span className="sr-only">Loading marketplace activity…</span>
				<Skeleton className="h-24" />
			</div>
		);
	}
	return (
		<>
			{query.isError && (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p
						role="alert"
						className="text-muted-foreground text-xs"
					>
						{query.data
							? "Could not refresh marketplace activity."
							: "Could not load marketplace activity."}
					</p>
					<Button
						variant="outline"
						size="xs"
						disabled={query.isFetching}
						onClick={() => query.refetch()}
					>
						Retry
					</Button>
				</div>
			)}
			{query.data &&
				(query.data.data.length > 0 ? (
					children
				) : (
					<p className="text-muted-foreground text-sm">No activity recorded for this selection.</p>
				))}
		</>
	);
}

export function MarketplaceActivityFeed({ resolveDestination }) {
	const [open, setOpen] = useState(false);
	const [filters, setFilters] = useState({});
	const [cursor, setCursor] = useState(null);
	const viewAll = useRef(null);
	const timeline = useRef(null);
	const sheetPath = cursor ?? activityPagePath({ per_page: 20, sort: "newest", ...filters });
	const preview = useQuery({
		queryKey: ["marketplace-activity", previewPath],
		queryFn: ({ signal }) => readMarketplaceActivity(previewPath, signal),
		staleTime: refreshInterval,
		refetchInterval: refreshInterval,
		refetchOnWindowFocus: true,
	});
	const page = useQuery({
		queryKey: ["marketplace-activity", sheetPath],
		queryFn: ({ signal }) => readMarketplaceActivity(sheetPath, signal),
		enabled: open,
		staleTime: refreshInterval,
		refetchOnWindowFocus: false,
	});
	const previous = activityCursorPath(page.data?.prev_page_url);
	const next = activityCursorPath(page.data?.next_page_url);

	function applyFilters(nextFilters) {
		setFilters(nextFilters);
		setCursor(null);
	}

	function navigate(link) {
		setCursor(link);
		timeline.current?.scrollIntoView({ block: "start" });
	}

	return (
		<>
			<section
				aria-labelledby="marketplace-activity-heading"
				className="bg-card text-card-foreground min-w-0 rounded-xl border"
			>
				<header className="flex items-center justify-between gap-2 border-b px-3 py-2">
					<h2
						id="marketplace-activity-heading"
						className="flex min-w-0 items-center gap-2 text-sm font-semibold"
					>
						<HugeiconsIcon
							icon={Clock01Icon}
							size={16}
							className="text-primary shrink-0"
							aria-hidden="true"
						/>
						Marketplace Activity
					</h2>
					<Button
						ref={viewAll}
						variant="link"
						size="xs"
						onClick={() => setOpen(true)}
					>
						View all
					</Button>
				</header>
				<div className="space-y-2 p-3">
					<FeedState query={preview}>
						{preview.data && (
							<ActivityTimeline
								events={preview.data.data.slice(0, 5)}
								now={preview.dataUpdatedAt}
								resolveDestination={resolveDestination}
							/>
						)}
					</FeedState>
				</div>
			</section>
			<Sheet
				open={open}
				onOpenChange={setOpen}
			>
				<SheetContent
					className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
					finalFocus={() => viewAll.current}
				>
					<SheetHeader className="shrink-0 border-b pr-14">
						<SheetTitle>Marketplace Activity</SheetTitle>
						<SheetDescription>Browse recorded changes across the marketplace.</SheetDescription>
					</SheetHeader>
					<div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
						<ActivityFeedFilters
							eventTypes={eventTypes}
							subjectTypes={subjectTypes}
							onApply={applyFilters}
							applied={filters}
						/>
						<div
							ref={timeline}
							className="space-y-3"
						>
							{page.data && (
								<div className="text-muted-foreground space-y-1 text-xs">
									<p>
										{utcFormat.format(new Date(page.data.from))} to{" "}
										{utcFormat.format(new Date(page.data.before))} UTC
									</p>
									{page.data.coverage?.state === "captured_only" && (
										<p>Captured events only. Historical activity is unavailable.</p>
									)}
								</div>
							)}
							<FeedState query={page}>
								{page.data && (
									<ActivityTimeline
										events={page.data.data}
										now={Math.max(page.dataUpdatedAt, preview.dataUpdatedAt)}
										resolveDestination={resolveDestination}
										detailed
									/>
								)}
							</FeedState>
						</div>
						{(previous || next) && (
							<nav
								aria-label="Activity pages"
								className="flex justify-between gap-2 border-t pt-3"
							>
								<Button
									variant="outline"
									size="sm"
									disabled={!previous || page.isFetching}
									onClick={() => navigate(previous)}
								>
									Previous
								</Button>
								<Button
									variant="outline"
									size="sm"
									disabled={!next || page.isFetching}
									onClick={() => navigate(next)}
								>
									Next
								</Button>
							</nav>
						)}
					</div>
				</SheetContent>
			</Sheet>
		</>
	);
}
