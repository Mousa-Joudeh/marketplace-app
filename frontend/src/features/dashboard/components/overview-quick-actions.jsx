import { Briefcase01Icon, Camera01Icon, Task01Icon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { overviewDestination } from "../api/overview.api";

const icons = {
	manage_users: UserMultipleIcon,
	provider_approval_queue: Task01Icon,
	manage_providers: Briefcase01Icon,
	browse_spaces: Camera01Icon,
};
const number = new Intl.NumberFormat();

export function OverviewQuickActions({ actions, selected, report, queueCount, resolveDestination }) {
	const items = selected
		.map((id) => actions.find((item) => item.id === id))
		.filter(Boolean)
		.map((item) => ({ ...item, to: overviewDestination(item.destination, resolveDestination) }))
		.filter((item) => item.to);
	if (!items.length) return null;

	return (
		<nav
			aria-label="Quick actions"
			className="flex flex-wrap gap-2"
		>
			{items.map((item) => {
				const reading = report?.kpis?.[item.count_metric_id];
				const count =
					reading?.state === "available"
						? reading.value
						: item.count_metric_id === "pending_providers"
							? queueCount
							: null;
				return (
					<Link
						key={item.id}
						to={item.to}
						className={buttonVariants({ variant: "outline", className: "bg-card" })}
					>
						<HugeiconsIcon
							icon={icons[item.id] ?? Task01Icon}
							className="text-primary"
							aria-hidden="true"
						/>
						{item.label}
						{Number.isFinite(count) && (
							<span className="bg-muted rounded-md px-1.5 text-xs tabular-nums">
								{number.format(count)}
							</span>
						)}
					</Link>
				);
			})}
		</nav>
	);
}
