import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { span as MotionSpan } from "motion/react-m";
import {
	ComputerIcon,
	Logout01Icon,
	Moon02Icon,
	Settings02Icon,
	Sun03Icon,
	UserIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePreferences } from "@/app/providers/Preferences";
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
import { ADMIN_APPEARANCE_PATH, ADMIN_PROFILE_PATH } from "@/config/admin-routes";
import { useSession, useSignOut } from "@/features/auth";
import { toastManager } from "@/store/notifications";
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

export function AdminProfileDropdown() {
	const { data } = useSession();
	const { logout, busy, error } = useSignOut();
	const { preferences, update, motionReduced } = usePreferences();
	const isOpen = useRef(false);
	const name = data?.name?.trim();
	const email = typeof data?.email === "string" ? data.email.trim() : "";
	const initials = name
		?.split(/\s+/)
		.slice(0, 2)
		.map((part) => Array.from(part)[0])
		.join("")
		.toLocaleUpperCase();

	useEffect(() => {
		if (error && !isOpen.current) {
			toastManager.add({ title: "Could not sign out", description: "Please try again." });
		}
	}, [error]);

	return (
		<DropdownMenu
			onOpenChange={(open) => {
				isOpen.current = open;
			}}
		>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="lg"
					/>
				}
				aria-label="Admin account"
				aria-description={name}
			>
				<Avatar>
					<AvatarImage src={data.avatar_path} />
					<AvatarFallback>{initials}</AvatarFallback>
				</Avatar>
				<div className="hidden min-w-0 flex-col items-start text-xs sm:flex">
					<p>{name}</p>
					<p className="text-muted-foreground capitalize">{data.role}</p>
				</div>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				sideOffset={8}
				aria-label="Admin account"
				className="border-border w-[min(280px,calc(100vw-1rem))] min-w-0 rounded-md border p-1.5 shadow-md ring-0"
			>
				<div className="flex items-center gap-2.5 px-2.5 py-2.5">
					<Avatar size="lg">
						<AvatarImage src={data.avatar_path} />
						<AvatarFallback>{initials}</AvatarFallback>
					</Avatar>{" "}
					<div className="min-w-0">
						<p className="truncate font-semibold">{name}</p>
						{email && <p className="text-muted-foreground truncate text-xs">{email}</p>}
					</div>
				</div>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuItem render={<Link to={ADMIN_PROFILE_PATH} />}>
						<HugeiconsIcon
							icon={UserIcon}
							aria-hidden="true"
						/>
						Profile
					</DropdownMenuItem>
					<DropdownMenuItem render={<Link to={ADMIN_APPEARANCE_PATH} />}>
						<HugeiconsIcon
							icon={Settings02Icon}
							aria-hidden="true"
						/>
						Settings
					</DropdownMenuItem>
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
					onClick={logout}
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
						Could not sign out. Please try again.
					</p>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
