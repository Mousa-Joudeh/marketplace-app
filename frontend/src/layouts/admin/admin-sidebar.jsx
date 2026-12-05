import { ADMIN_HOME_PATH } from "@/config/admin-routes";
import { useState } from "react";
import { Link, NavLink } from "react-router";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { brand } from "@/config/brand";
import { adminPages, adminSidebarGroups } from "@/config/admin-navigation";

function Navigation({ iconsOnly = false, onNavigate }) {
	return (
		<nav
			aria-label="Main navigation"
			className={iconsOnly ? "grid gap-4 px-2 py-4" : "grid gap-5 px-4 py-4"}
		>
			{adminSidebarGroups.map(([group, items]) => (
				<div
					key={group}
					role="group"
					aria-label={group}
					className="grid gap-1"
				>
					{!iconsOnly && <p className="text-muted-foreground px-2 pb-1 text-xs font-medium">{group}</p>}
					{items.map((key) => {
						const { path: to, label, icon } = adminPages[key];
						const link = (
							<NavLink
								key={to}
								end={to === ADMIN_HOME_PATH}
								to={to}
								aria-label={label}
								onClick={onNavigate}
								className={
									"group hover:bg-sidebar-accent focus-visible:ring-sidebar-ring aria-[current=page]:bg-primary/10 flex min-h-9 items-center gap-3 rounded-md text-sm transition-colors outline-none focus-visible:ring-2 aria-[current=page]:font-semibold aria-[current=page]:text-[color:color-mix(in_srgb,var(--primary),var(--sidebar-foreground)_55%)] " +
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
							<Tooltip key={to}>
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
			))}
		</nav>
	);
}

export function AdminBrand({ iconsOnly = false }) {
	return (
		<Link
			to={ADMIN_HOME_PATH}
			aria-label={brand.name}
			className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight"
		>
			<span
				aria-hidden="true"
				className="bg-primary grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold text-zinc-950"
			>
				{brand.initials}
			</span>
			{!iconsOnly && <span className="truncate">{brand.name}</span>}
		</Link>
	);
}

export function AdminSidebar({ mode, control }) {
	const collapsed = mode === "hidden";
	const iconsOnly = mode === "icons";
	return (
		<aside
			aria-label="Desktop sidebar"
			inert={collapsed}
			className={
				"desktop-sidebar bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-40 hidden w-(--admin-sidebar-width) flex-col overflow-hidden md:flex " +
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
						<AdminBrand iconsOnly={iconsOnly} />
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

export function MobileNavigation() {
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
