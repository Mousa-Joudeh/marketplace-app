import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import {
	Alert02Icon,
	Calendar03Icon,
	Clock01Icon,
	Message01Icon,
	Notification01Icon,
	StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { queueBookingRoute } from "@/features/provider/bookings/utils/provider-booking-model.js";
import { providerOverview } from "@/features/provider/overview/api/provider-overview.api.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerTimestamp, queueTypes } from "@/features/provider/overview/utils/provider-overview-model.js";

const limit = 25;
const filters = [
	{ value: "all", label: "All alert types" },
	...Object.entries(queueTypes).map(([value, label]) => ({ value, label })),
];
const kinds = {
	delivery_overdue: { icon: Alert02Icon, priority: "Overdue", badge: "destructive", time: "Due" },
	delivery_due: { icon: Clock01Icon, priority: "Due soon", badge: "secondary", time: "Due" },
	pending_booking: { icon: Calendar03Icon, time: "Requested" },
	unread_thread: { icon: Message01Icon, time: "First unread" },
	unanswered_review: { icon: StarIcon, time: "Published" },
};

function knownItems(query) {
	return query.isSuccess ? query.data.data.filter(({ type }) => Object.hasOwn(kinds, type)) : [];
}

function countLabel(count, capped) {
	return capped ? count + " shown" : count + (count === 1 ? " alert" : " alerts");
}

function AlertRow({ item, onNavigate }) {
	const { type, subject_id, booking_id, occurred_or_due_at } = item;
	const { icon, priority, badge, time } = kinds[type];
	const destination = type === "unanswered_review" ? "/provider/reviews" : queueBookingRoute(type, booking_id);
	const timestamp = providerTimestamp(occurred_or_due_at);
	const content = (
		<>
			<HugeiconsIcon
				icon={icon}
				aria-hidden="true"
				className="text-muted-foreground mt-0.5 size-4 shrink-0"
			/>
			<div className="min-w-0 flex-1">
				<p className="text-sm leading-tight font-medium">{queueTypes[type]}</p>
				<p className="text-muted-foreground mt-1 text-xs break-words">
					{type === "unanswered_review" ? "Review #" + subject_id : "Booking #" + booking_id}
				</p>
				{timestamp && (
					<time
						dateTime={occurred_or_due_at}
						className="text-muted-foreground mt-1 block text-xs"
					>
						{time} {timestamp}
					</time>
				)}
			</div>
			{priority && <Badge variant={badge}>{priority}</Badge>}
		</>
	);
	const rowClass = "flex min-w-0 items-start gap-2 rounded-md px-2 py-2.5";
	return (
		<li>
			{destination ? (
				<Link
					to={destination}
					onClick={(event) => {
						if (
							!event.defaultPrevented &&
							event.button === 0 &&
							!event.metaKey &&
							!event.ctrlKey &&
							!event.shiftKey &&
							!event.altKey
						)
							onNavigate();
					}}
					className={
						rowClass +
						" hover:bg-accent focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset"
					}
				>
					{content}
				</Link>
			) : (
				<div className={rowClass}>{content}</div>
			)}
		</li>
	);
}

export function ProviderOperationalAlerts({ accountId, queue, onDenied }) {
	const [open, setOpen] = useState(false);
	const [type, setType] = useState("all");
	const filtered = useQuery({
		queryKey: [...workspaceKey(accountId), "alerts", type],
		queryFn: ({ signal }) => providerOverview.alerts(type, signal),
		enabled: open && type !== "all",
		refetchInterval: 60_000,
		gcTime: 0,
	});
	const query = type === "all" ? queue : filtered;
	const denied = useWorkspaceAccessErrors(onDenied, filtered.error);
	if (denied) return null;
	const items = knownItems(query);
	const count = knownItems(queue).length;
	const globalCapped = queue.isSuccess && queue.data.data.length >= limit;
	const capped = query.isSuccess && query.data.data.length >= limit;
	return (
		<Popover
			open={open}
			onOpenChange={setOpen}
		>
			<PopoverTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						className="relative"
						aria-label={
							queue.isSuccess
								? "Operational alerts, " + countLabel(count, globalCapped)
								: "Operational alerts"
						}
					/>
				}
			>
				<HugeiconsIcon
					icon={Notification01Icon}
					aria-hidden="true"
				/>
				{count > 0 && (
					<span
						aria-hidden="true"
						className={
							"border-background pointer-events-none absolute end-0 top-0 rounded-full border " +
							(globalCapped
								? "bg-primary size-2"
								: "bg-muted text-foreground grid min-w-4 place-items-center px-0.5 text-[10px] leading-none tabular-nums")
						}
					>
						{!globalCapped && count}
					</span>
				)}
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-label="Operational alerts"
				className="w-80 max-w-[calc(100vw-2rem)] gap-3"
			>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="text-sm font-semibold">Operational alerts</h2>
					{query.isSuccess && (
						<span
							role="status"
							className="text-muted-foreground text-xs tabular-nums"
						>
							{countLabel(items.length, capped)}
						</span>
					)}
				</div>
				<Select
					value={type}
					items={filters}
					onValueChange={(next) => setType(next ?? "all")}
				>
					<SelectTrigger
						aria-label="Alert type"
						className="w-full"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent alignItemWithTrigger={false}>
						{filters.map(({ value, label }) => (
							<SelectItem
								key={value}
								value={value}
							>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<div
					className="max-h-[min(20rem,55dvh)] overflow-y-auto overscroll-contain"
					aria-busy={query.isPending}
				>
					{query.isPending && (
						<p
							role="status"
							className="text-muted-foreground px-2 py-3 text-sm"
						>
							Loading alerts…
						</p>
					)}
					{query.isError && (
						<div
							role="alert"
							className="grid gap-2 px-2 py-3 text-sm"
						>
							<p>Could not load alerts.</p>
							<Button
								type="button"
								size="sm"
								variant="outline"
								className="justify-self-start"
								onClick={() => query.refetch()}
							>
								Retry
							</Button>
						</div>
					)}
					{query.isSuccess &&
						(items.length ? (
							<ul className="divide-y">
								{items.map((item) => (
									<AlertRow
										key={item.type + ":" + item.subject_id}
										item={item}
										onNavigate={() => setOpen(false)}
									/>
								))}
							</ul>
						) : (
							<p className="text-muted-foreground px-2 py-3 text-sm">
								No operational alerts for this filter.
							</p>
						))}
				</div>
			</PopoverContent>
		</Popover>
	);
}
