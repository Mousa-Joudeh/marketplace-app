import { useState } from "react";
import { Link, NavLink } from "react-router";
import {
	AiMagicIcon,
	Analytics01Icon,
	Briefcase01Icon,
	Calendar03Icon,
	Camera01Icon,
	Menu01Icon,
	LockPasswordIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const providerNavigation = [
	[
		"Workspace",
		[
			{ id: "overview", label: "Overview", path: "/provider/overview", icon: Analytics01Icon, available: true },
			{ id: "bookings", label: "Bookings", path: "/provider/bookings", icon: Calendar03Icon, available: true },
			{
				id: "availability",
				label: "Availability",
				path: "/provider/availability",
				icon: Calendar03Icon,
				available: true,
			},
		],
	],
	[
		"Catalog",
		[
			{ id: "spaces", label: "Spaces", path: "/provider/catalog/spaces", icon: Camera01Icon, available: true },
			{
				id: "services",
				label: "Services",
				path: "/provider/catalog/services",
				icon: Briefcase01Icon,
				available: true,
			},
			{
				id: "packages",
				label: "Packages",
				path: "/provider/catalog/packages",
				icon: Briefcase01Icon,
				available: true,
			},
			{
				id: "equipment",
				label: "Equipment",
				path: "/provider/catalog/equipment",
				icon: Camera01Icon,
				available: true,
			},
		],
	],
	[
		"Business",
		[
			{
				id: "analytics",
				label: "Analytics",
				path: "/provider/analytics",
				icon: Analytics01Icon,
				available: true,
			},
			{ id: "finance", label: "Finance", path: "/provider/finance", icon: Briefcase01Icon, available: true },
			{ id: "reviews", label: "Reviews", path: "/provider/reviews", icon: Camera01Icon, available: true },
		],
	],
	["Intelligence", [{ id: "ai", label: "AI Assistant", path: "/provider/ai", icon: AiMagicIcon, available: true }]],
	[
		"Account",
		[
			{
				id: "profile",
				label: "Business Profile",
				path: "/provider/profile",
				icon: Briefcase01Icon,
				available: true,
			},
			{ id: "portfolio", label: "Portfolio", path: "/provider/portfolio", icon: Camera01Icon, available: true },
			{ id: "activity", label: "Activity", path: "/provider/activity", icon: Calendar03Icon, available: true },
			{
				id: "security",
				label: "Account Security",
				path: "/provider/account/security",
				icon: LockPasswordIcon,
				available: true,
			},
		],
	],
];

export function providerDestination(id) {
	return providerNavigation.flatMap(([, items]) => items).find((item) => item.id === id && item.available)?.path;
}

export function ProviderBrand({ iconsOnly = false }) {
	return (
		<Link
			to="/provider/overview"
			aria-label="Capture Provider"
			className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight"
		>
			<span
				aria-hidden="true"
				className="bg-primary grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold text-zinc-950"
			>
				C
			</span>
			{!iconsOnly && <span className="truncate">Capture Provider</span>}
		</Link>
	);
}

function Navigation({ iconsOnly = false, onNavigate }) {
	return (
		<nav
			aria-label="Provider navigation"
			className={iconsOnly ? "grid gap-4 px-2 py-4" : "grid gap-5 px-4 py-4"}
		>
			{providerNavigation.map(([group, items]) => {
				const visible = items.filter((item) => item.available);
				if (!visible.length) return null;
				return (
					<div
						key={group}
						role="group"
						aria-label={group}
						className="grid gap-1"
					>
						{!iconsOnly && <p className="text-muted-foreground px-2 pb-1 text-xs font-medium">{group}</p>}
						{visible.map(({ path, label, icon }) => {
							const link = (
								<NavLink
									key={path}
									end={path === "/provider/overview"}
									to={path}
									aria-label={label}
									onClick={onNavigate}
									className={
										"hover:bg-sidebar-accent focus-visible:ring-sidebar-ring aria-[current=page]:bg-primary/10 flex min-h-9 items-center gap-3 rounded-md text-sm transition-colors outline-none focus-visible:ring-2 aria-[current=page]:font-semibold aria-[current=page]:text-[color:color-mix(in_srgb,var(--primary),var(--sidebar-foreground)_55%)] " +
										(iconsOnly ? "justify-center" : "px-2")
									}
								>
									<HugeiconsIcon
										icon={icon}
										size={17}
										aria-hidden="true"
										className="shrink-0"
									/>
									{!iconsOnly && label}
								</NavLink>
							);
							return iconsOnly ? (
								<Tooltip key={path}>
									<TooltipTrigger
										render={link}
										nativeButton={false}
									/>
									<TooltipContent side="right">{label}</TooltipContent>
								</Tooltip>
							) : (
								link
							);
						})}
					</div>
				);
			})}
		</nav>
	);
}

export function ProviderSidebar({ mode, control }) {
	const collapsed = mode === "hidden";
	const iconsOnly = mode === "icons";
	return (
		<aside
			aria-label="Desktop sidebar"
			inert={collapsed}
			className={
				"desktop-sidebar bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-40 hidden w-(--provider-sidebar-width) flex-col overflow-hidden md:flex " +
				(collapsed ? "pointer-events-none" : "border-sidebar-border border-r")
			}
		>
			{!collapsed && (
				<>
					<div
						className={
							"flex h-16 shrink-0 items-center " +
							(iconsOnly ? "justify-center" : "justify-between gap-2 px-4")
						}
					>
						<ProviderBrand iconsOnly={iconsOnly} />
						{control}
					</div>
					<div className="desktop-sidebar-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
						<Navigation iconsOnly={iconsOnly} />
					</div>
				</>
			)}
		</aside>
	);
}

export function ProviderMobileNavigation() {
	const [open, setOpen] = useState(false);
	return (
		<Sheet
			open={open}
			onOpenChange={setOpen}
		>
			<SheetTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						className="md:hidden"
						aria-label="Open navigation"
					/>
				}
			>
				<HugeiconsIcon
					icon={Menu01Icon}
					aria-hidden="true"
				/>
			</SheetTrigger>
			<SheetContent
				side="left"
				className="overflow-y-auto"
			>
				<SheetHeader>
					<SheetTitle>Navigation</SheetTitle>
				</SheetHeader>
				<Navigation onNavigate={() => setOpen(false)} />
			</SheetContent>
		</Sheet>
	);
}
