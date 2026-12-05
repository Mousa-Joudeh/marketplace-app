import { Briefcase01Icon, Calendar03Icon, Task01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { adminPages } from "@/config/admin-navigation";
import { queues } from "@/features/dashboard/operations";

const presentation = {
	past_start_pending_bookings: {
		icon: Calendar03Icon,
		tone: "bg-destructive/10 text-destructive",
		priority: "High",
		describe: (count) => `${count} past the scheduled start`,
	},
	upcoming_pending_bookings: {
		icon: Calendar03Icon,
		tone: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
		priority: "Medium",
		describe: (count) => `${count} starting within 24 hours`,
	},
	pending_providers: {
		icon: Briefcase01Icon,
		tone: "bg-muted text-foreground",
		priority: "Normal",
		describe: (count) => `${count} awaiting review`,
	},
};

export function SmartOperationalQueue({ query }) {
	const counts = query.data?.counts.by_type;
	const total = counts && queues.reduce((sum, { value }) => sum + counts[value], 0);
	const queuePath = adminPages.workQueue.path;

	return (
		<section
			aria-labelledby="smart-queue-title"
			className="bg-card text-card-foreground min-w-0 rounded-xl border"
		>
			<header className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
				<div className="flex items-center gap-2">
					<HugeiconsIcon
						icon={Task01Icon}
						className="text-primary"
						size={16}
						aria-hidden="true"
					/>
					<h2
						id="smart-queue-title"
						className="text-sm font-semibold"
					>
						Needs your attention
					</h2>
					{total !== undefined && (
						<span
							aria-label={`${total} total`}
							className="bg-muted rounded-full px-2 py-0.5 text-xs font-medium tabular-nums"
						>
							{total.toLocaleString()}
						</span>
					)}
				</div>
				<Link
					to={queuePath}
					className={buttonVariants({ variant: "link", size: "sm" })}
				>
					View all
				</Link>
			</header>
			{query.isPending && (
				<p
					role="status"
					className="text-muted-foreground border-t px-4 py-3 text-sm"
				>
					Loading work queue…
				</p>
			)}
			{query.isError && (
				<div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2">
					<p
						role="alert"
						className="text-sm"
					>
						{counts ? "Could not refresh the work queue." : "Could not load the work queue."}
					</p>
					<Button
						variant="outline"
						size="sm"
						onClick={() => query.refetch()}
						disabled={query.isFetching}
					>
						Retry
					</Button>
				</div>
			)}
			{counts && (
				<>
					{total === 0 && (
						<p className="text-muted-foreground border-t px-4 py-2 text-sm">
							All clear. Nothing needs your attention.
						</p>
					)}
					<ul className="divide-y border-t">
						{queues.map(({ value, label }) => {
							const { icon, tone, priority, describe } = presentation[value];
							const count = counts[value];
							return (
								<li
									key={value}
									className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5"
								>
									<span className={`grid size-8 shrink-0 place-items-center rounded-md ${tone}`}>
										<HugeiconsIcon
											icon={icon}
											size={16}
											aria-hidden="true"
										/>
									</span>
									<div className="min-w-0 flex-1">
										<h3 className="text-sm font-medium">{label}</h3>
										<p className="text-muted-foreground text-xs">
											<span className="sr-only">{priority} priority. </span>
											{describe(count.toLocaleString())}
										</p>
									</div>
									<Link
										to={`${queuePath}?${new URLSearchParams({ type: value, ...(query.data.as_of ? { as_of: query.data.as_of } : {}) })}`}
										aria-label={`Review ${label.toLowerCase()}`}
										className={buttonVariants({ variant: "outline", size: "sm" })}
									>
										Review
									</Link>
								</li>
							);
						})}
					</ul>
				</>
			)}
		</section>
	);
}
