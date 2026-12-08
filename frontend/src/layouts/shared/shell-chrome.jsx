import { useState } from "react";
import { Link, NavLink } from "react-router";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function ShellHeader({
	before,
	mobile,
	brand,
	control,
	breadcrumbs,
	toolsLabel,
	children,
	compactMobile = false,
}) {
	return (
		<header
			className={
				"bg-sidebar sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-5" +
				(compactMobile ? " max-md:flex-nowrap" : "")
			}
		>
			{before}
			<div className="flex min-w-0 flex-1 items-center gap-2">
				{mobile}
				{brand && <div className="md:hidden">{brand}</div>}
				{control}
				{breadcrumbs}
			</div>
			<div
				role="group"
				aria-label={toolsLabel}
				className="flex min-w-0 items-center gap-1 sm:gap-2"
			>
				{children}
			</div>
		</header>
	);
}

function Navigation({ groups, home, label: navLabel, linkClass = "", iconsOnly = false, onNavigate }) {
	return (
		<nav
			aria-label={navLabel}
			className={iconsOnly ? "grid gap-4 px-2 py-4" : "grid gap-5 px-4 py-4"}
		>
			{groups.map(([group, items]) => (
				<div
					key={group}
					role="group"
					aria-label={group}
					className="grid gap-1"
				>
					{!iconsOnly && <p className="text-muted-foreground px-2 pb-1 text-xs font-medium">{group}</p>}
					{items.map(({ path: to, label, icon }) => {
						const link = (
							<NavLink
								key={to}
								end={to === home}
								to={to}
								aria-label={label}
								onClick={onNavigate}
								className={
									linkClass +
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

export function ShellBrand({ home, name, initials, iconsOnly = false, onNavigate }) {
	return (
		<Link
			to={home}
			onClick={onNavigate}
			aria-label={name}
			className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight"
		>
			<span
				aria-hidden="true"
				className="bg-primary grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold text-zinc-950"
			>
				{initials}
			</span>
			{!iconsOnly && <span className="truncate">{name}</span>}
		</Link>
	);
}

export function ShellSidebar({ mode, control, Brand, widthClass, navigation, identity }) {
	const collapsed = mode === "hidden";
	const iconsOnly = mode === "icons";
	return (
		<aside
			aria-label="Desktop sidebar"
			inert={collapsed}
			className={
				"desktop-sidebar bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden md:flex " +
				widthClass +
				" " +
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
						<Brand iconsOnly={iconsOnly} />
						{control}
					</div>
					<div className="desktop-sidebar-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
						{identity}
						<Navigation
							{...navigation}
							iconsOnly={iconsOnly}
						/>
					</div>
				</>
			)}
		</aside>
	);
}

export function ShellMobileNavigation({ navigation, renderBrand, renderIdentity }) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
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
					<SheetTitle className={renderBrand ? "sr-only" : undefined}>Navigation</SheetTitle>
					{renderBrand?.(close)}
				</SheetHeader>
				{renderIdentity?.(close)}
				<Navigation
					{...navigation}
					onNavigate={close}
				/>
			</SheetContent>
		</Sheet>
	);
}
