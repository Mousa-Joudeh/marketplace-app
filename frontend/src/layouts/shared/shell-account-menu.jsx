import { Link } from "react-router";
import { span as MotionSpan } from "motion/react-m";
import { ComputerIcon, Logout01Icon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePreferences } from "@/app/providers/preferences";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

const themes = [
	{ value: "light", label: "Light", icon: Sun03Icon },
	{ value: "dark", label: "Dark", icon: Moon02Icon },
	{ value: "system", label: "System", icon: ComputerIcon },
];

function moveThemeFocus(event) {
	if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
	const items = [...event.currentTarget.querySelectorAll('[role="menuitemradio"]')];
	const current = items.indexOf(document.activeElement);
	if (current < 0) return;

	event.preventDefault();
	event.stopPropagation();
	const direction = event.key === "ArrowRight" ? 1 : -1;
	items[(current + direction + items.length) % items.length].focus();
}

export function ShellAccountMenu({
	label,
	name,
	email,
	role,
	avatar,
	links,
	onOpenChange,
	onSignOut,
	busy,
	error,
	compactMobile = false,
}) {
	const { preferences, update, motionReduced } = usePreferences();
	const initials = name
		?.split(/\s+/)
		.slice(0, 2)
		.map((part) => Array.from(part)[0])
		.join("")
		.toLocaleUpperCase();

	return (
		<DropdownMenu onOpenChange={onOpenChange}>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="lg"
						className={compactMobile ? "max-md:size-9 max-md:p-0" : undefined}
					/>
				}
				aria-label={label}
				aria-description={name}
			>
				<Avatar>
					<AvatarImage src={avatar} />
					<AvatarFallback>{initials}</AvatarFallback>
				</Avatar>
				<div
					className={
						compactMobile
							? "hidden min-w-0 flex-col items-start text-xs md:flex"
							: "hidden min-w-0 flex-col items-start text-xs sm:flex"
					}
				>
					<p className={compactMobile ? "max-w-36 truncate" : undefined}>{name}</p>
					<p className="text-muted-foreground capitalize">{role}</p>
				</div>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				sideOffset={8}
				aria-label={label}
				className="border-border w-[min(280px,calc(100vw-1rem))] min-w-0 rounded-md border p-1.5 shadow-md ring-0"
			>
				<div className="flex items-center gap-2.5 px-2.5 py-2.5">
					<Avatar size="lg">
						<AvatarImage src={avatar} />
						<AvatarFallback>{initials}</AvatarFallback>
					</Avatar>{" "}
					<div className="min-w-0">
						<p className="truncate font-semibold">{name}</p>
						{email && <p className="text-muted-foreground truncate text-xs">{email}</p>}
					</div>
				</div>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					{links.map(({ to, label, icon }) => (
						<DropdownMenuItem
							key={to}
							render={<Link to={to} />}
						>
							<HugeiconsIcon
								icon={icon}
								aria-hidden="true"
							/>
							{label}
						</DropdownMenuItem>
					))}
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup className="px-2.5 pt-1 pb-2">
					<DropdownMenuLabel className="px-0 pb-2 font-semibold uppercase">Theme</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						aria-label="Theme"
						value={preferences.theme}
						onValueChange={(value) => update("theme", value)}
						onKeyDown={moveThemeFocus}
						className="bg-muted grid grid-cols-3 gap-0.5 rounded-md p-0.5"
					>
						{themes.map(({ value, label, icon }) => (
							<DropdownMenuRadioItem
								key={value}
								value={value}
								closeOnClick={false}
								className="text-muted-foreground data-checked:text-foreground focus-visible:outline-foreground isolate justify-center gap-1 px-1 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-[-2px] data-checked:font-medium [&_[data-slot=dropdown-menu-radio-item-indicator]]:hidden"
							>
								<MotionSpan
									aria-hidden="true"
									initial={false}
									animate={{ opacity: preferences.theme === value ? 1 : 0 }}
									transition={{ duration: motionReduced ? 0 : 0.15 }}
									className="bg-popover ring-border pointer-events-none absolute inset-0 -z-10 rounded-sm ring-1"
								/>
								<HugeiconsIcon
									icon={icon}
									aria-hidden="true"
									className="size-3.5"
								/>
								{label}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					closeOnClick={false}
					aria-disabled={busy}
					onClick={onSignOut}
				>
					<HugeiconsIcon
						icon={Logout01Icon}
						aria-hidden="true"
					/>
					{busy ? "Signing out…" : "Sign out"}
				</DropdownMenuItem>
				{busy && (
					<p
						role="status"
						className="sr-only"
					>
						Signing out…
					</p>
				)}
				{error && (
					<p
						role="alert"
						className="text-destructive px-2.5 py-2 text-xs"
					>
						{error}
					</p>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
