import { Cancel01Icon, ComputerIcon, Moon02Icon, Notification01Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Toast } from "@base-ui/react/toast";
import { usePreferences } from "@/app/providers/preferences";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toastManager, useNotifications } from "@/store/notifications";
import { CommandPalette } from "@/features/search/components/command-palette";
import { AppearancePreferencesSheet } from "@/features/settings/components/appearance-preferences-sheet";
import { AdminBreadcrumbs } from "./admin-breadcrumbs";
import { AdminProfileDropdown } from "./admin-profile-dropdown";
import { AdminBrand, MobileNavigation } from "./admin-sidebar";
import { AskAiButton } from "./ask-ai-button";

function NotificationMenu() {
	const { items, read, clear } = useNotifications();
	const unread = items.filter((item) => !item.read).length;
	return (
		<Popover>
			<PopoverTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						aria-label={unread ? "Notifications, " + unread + " unread" : "Notifications"}
					/>
				}
			>
				<HugeiconsIcon
					icon={Notification01Icon}
					aria-hidden="true"
				/>
				{unread > 0 && <span className="sr-only">{unread} unread</span>}
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="w-72 max-w-[calc(100vw-2rem)]"
			>
				<div className="flex items-center justify-between gap-2">
					<h2 className="font-semibold">Notifications {unread > 0 && "(" + unread + ")"}</h2>
					{items.length > 0 && (
						<Button
							variant="ghost"
							size="sm"
							onClick={clear}
						>
							Clear
						</Button>
					)}
				</div>
				{items.length ? (
					<ul className="max-h-72 space-y-2 overflow-auto">
						{items.map((item) => (
							<li
								key={item.id}
								className="flex items-start justify-between gap-2 border-t pt-2"
							>
								<div>
									<p className="font-medium">{item.title}</p>
									<p className="text-muted-foreground text-sm">{item.description}</p>
								</div>
								{!item.read && (
									<Button
										variant="ghost"
										size="sm"
										onClick={() => read(item.id)}
									>
										Mark read
									</Button>
								)}
							</li>
						))}
					</ul>
				) : (
					<p className="text-muted-foreground text-sm">No notifications yet.</p>
				)}
			</PopoverContent>
		</Popover>
	);
}

function ToastViewport() {
	const { toasts } = Toast.useToastManager();
	return (
		<Toast.Portal>
			<Toast.Viewport className="fixed right-4 bottom-4 z-[70] grid w-80 max-w-[calc(100vw-2rem)] gap-2">
				{toasts.map((toast) => (
					<Toast.Root
						key={toast.id}
						toast={toast}
						className="bg-popover text-popover-foreground rounded border p-4 shadow"
					>
						<Toast.Content className="flex items-start justify-between gap-2">
							<div>
								<Toast.Title className="font-medium" />
								<Toast.Description className="text-muted-foreground text-sm" />
							</div>
							<Toast.Close
								render={
									<Button
										variant="ghost"
										size="icon-sm"
										aria-label="Dismiss notification"
									/>
								}
							>
								<HugeiconsIcon
									icon={Cancel01Icon}
									aria-hidden="true"
								/>
							</Toast.Close>
						</Toast.Content>
					</Toast.Root>
				))}
			</Toast.Viewport>
		</Toast.Portal>
	);
}

export function Toasts() {
	return (
		<Toast.Provider toastManager={toastManager}>
			<ToastViewport />
		</Toast.Provider>
	);
}

const themes = {
	system: { label: "System", icon: ComputerIcon, next: "dark" },
	dark: { label: "Dark", icon: Moon02Icon, next: "light" },
	light: { label: "Light", icon: Sun03Icon, next: "system" },
};

export function ThemeSwitcher() {
	const { preferences, update } = usePreferences();
	const { label, icon, next } = themes[preferences.theme];
	const nextLabel = themes[next].label;
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={`Theme: ${label}`}
			aria-description={`Switch to ${nextLabel} theme`}
			title={`Theme: ${label} · Switch to ${nextLabel}`}
			onClick={() => update("theme", next)}
		>
			<HugeiconsIcon
				icon={icon}
				aria-hidden="true"
			/>
		</Button>
	);
}

export function AdminHeader({ control, resolveSearchPath }) {
	const [preferencesOpen, setPreferencesOpen] = useState(false);
	return (
		<header className="bg-sidebar sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-5">
			<div className="flex min-w-0 flex-1 items-center gap-2">
				<MobileNavigation />
				<div className="md:hidden">
					<AdminBrand iconsOnly />
				</div>
				{control}
				<AdminBreadcrumbs />
			</div>
			<div
				role="group"
				aria-label="Admin tools"
				className="flex min-w-0 items-center gap-1 sm:gap-2"
			>
				<CommandPalette
					resolvePath={resolveSearchPath}
					onOpenPreferences={() => setPreferencesOpen(true)}
				/>
				<AskAiButton />
				<ThemeSwitcher />
				<AppearancePreferencesSheet
					open={preferencesOpen}
					onOpenChange={setPreferencesOpen}
				/>
				<NotificationMenu />
				<AdminProfileDropdown />
			</div>
		</header>
	);
}
import { useState } from "react";
