import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useMatches } from "react-router";
import { Notification01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AppearancePreferencesSheet } from "@/features/settings/components/appearance-preferences-sheet";
import { ThemeSwitcher } from "@/layouts/admin/admin-header";
import { providerError } from "@/features/provider/identity/api/provider-identity.api.js";
import { useProviderAuthNavigation } from "@/features/provider/identity/hooks/use-provider-session.js";
import { providerOverview } from "@/features/provider/overview/api/provider-overview.api.js";
import { ProviderQueueItems } from "@/features/provider/overview/components/provider-operational-queue.jsx";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { queueTypes } from "@/features/provider/overview/utils/provider-overview-model.js";
import { ProviderBrand, ProviderMobileNavigation } from "./provider-sidebar.jsx";

function OperationalAlerts({ accountId, queue, onDenied }) {
	const [open, setOpen] = useState(false);
	const [type, setType] = useState("");
	const filtered = useQuery({
		queryKey: [...workspaceKey(accountId), "alerts", type],
		queryFn: ({ signal }) => providerOverview.alerts(type, signal),
		enabled: open && Boolean(type),
		refetchInterval: 60_000,
		gcTime: 0,
	});
	const query = type ? filtered : queue;
	const denied = useWorkspaceAccessErrors(onDenied, filtered.error);
	const count = queue.isSuccess ? queue.data.data.length : null;

	if (denied) return null;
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
							count
								? "Operational alerts, " + count + (count === 25 ? " shown" : "")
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
						className="bg-primary absolute end-1 top-1 size-2 rounded-full"
						aria-hidden="true"
					/>
				)}
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-label="Operational alerts"
				className="w-80 max-w-[calc(100vw-2rem)] gap-3"
			>
				<h2 className="text-sm font-semibold">Operational alerts</h2>
				<label className="grid gap-1.5 text-xs">
					Alert type
					<select
						value={type}
						onChange={(event) => setType(event.target.value)}
						className="bg-background rounded-md border px-2 py-2 text-sm"
					>
						<option value="">All priorities</option>
						{Object.entries(queueTypes).map(([value, label]) => (
							<option
								key={value}
								value={value}
							>
								{label}
							</option>
						))}
					</select>
				</label>
				<div
					className="max-h-80 overflow-y-auto overscroll-contain"
					aria-busy={query.isPending}
				>
					{query.isPending && (
						<p
							role="status"
							className="text-muted-foreground text-sm"
						>
							Loading alerts…
						</p>
					)}
					{query.isError && (
						<div
							role="alert"
							className="grid gap-2 text-sm"
						>
							<p>Could not load alerts.</p>
							<Button
								size="sm"
								variant="outline"
								onClick={() => query.refetch()}
							>
								Retry
							</Button>
						</div>
					)}
					{query.isSuccess && (
						<ProviderQueueItems
							items={query.data.data}
							emptyMessage="No operational alerts."
						/>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}

function ProviderAccount({ user }) {
	const { signOut } = useProviderAuthNavigation();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const name = user.name || "Provider";
	const initials = name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((part) => part[0])
		.join("")
		.toUpperCase();

	async function logout() {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			await signOut();
		} catch (failure) {
			setError(providerError(failure));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Popover>
			<PopoverTrigger
				render={
					<Button
						variant="ghost"
						className="gap-2 px-1 sm:px-2"
						aria-label="Provider account"
					/>
				}
			>
				<Avatar className="size-8">
					<AvatarFallback>{initials}</AvatarFallback>
				</Avatar>
				<span className="hidden max-w-32 truncate text-xs lg:inline">{name}</span>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-label="Provider account"
				className="w-56 gap-2"
			>
				<p className="truncate text-sm font-medium">{name}</p>
				<Link
					className="hover:bg-muted focus-visible:ring-ring rounded-md px-2 py-1.5 text-sm focus-visible:ring-2"
					to="/provider/onboarding"
				>
					Application status
				</Link>
				<Button
					variant="outline"
					onClick={logout}
					disabled={busy}
				>
					{busy ? "Signing out…" : "Sign out"}
				</Button>
				{error && (
					<p
						role="alert"
						className="text-destructive text-sm"
					>
						{error}
					</p>
				)}
			</PopoverContent>
		</Popover>
	);
}

export function ProviderHeader({ user, control, queue, onDenied }) {
	const [appearanceOpen, setAppearanceOpen] = useState(false);
	const label = useMatches()
		.map(({ handle }) => handle?.providerLabel)
		.filter(Boolean)
		.at(-1);
	return (
		<header className="bg-sidebar sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-5">
			<a
				href="#provider-content"
				className="bg-background sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:p-2"
			>
				Skip to content
			</a>
			<div className="flex min-w-0 flex-1 items-center gap-2">
				<ProviderMobileNavigation />
				<div className="md:hidden">
					<ProviderBrand iconsOnly />
				</div>
				{control}
				<nav
					aria-label="Breadcrumb"
					className="flex min-w-0 items-center gap-2 text-sm"
				>
					<span className="text-muted-foreground hidden sm:inline">Workspace</span>
					<span
						className="text-muted-foreground hidden sm:inline"
						aria-hidden="true"
					>
						/
					</span>
					<span
						className="text-primary truncate font-medium"
						aria-current="page"
					>
						{label}
					</span>
				</nav>
			</div>
			<div
				role="group"
				aria-label="Provider tools"
				className="flex min-w-0 items-center gap-1 sm:gap-2"
			>
				<ThemeSwitcher />
				<AppearancePreferencesSheet
					open={appearanceOpen}
					onOpenChange={setAppearanceOpen}
				/>
				<OperationalAlerts
					accountId={user.id}
					queue={queue}
					onDenied={onDenied}
				/>
				<ProviderAccount user={user} />
			</div>
		</header>
	);
}
