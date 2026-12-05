import { Add01Icon, ComputerIcon, Moon02Icon, SlidersHorizontalIcon, Sun03Icon } from "@hugeicons/core-free-icons";
import { adminPages, categoryCreatePath } from "../../config/admin-navigation.js";

const commands = [
	{
		id: "create-category",
		label: "Create category",
		keywords: "add new catalog",
		icon: Add01Icon,
		to: categoryCreatePath,
	},
	{
		id: "pending-providers",
		label: "Review pending providers",
		keywords: "approval queue",
		icon: adminPages.providers.icon,
		to: { pathname: adminPages.workQueue.path, search: "?type=pending_providers" },
	},
	{
		id: "pending-bookings",
		label: "Review upcoming pending bookings",
		keywords: "reservations queue",
		icon: adminPages.bookings.icon,
		to: { pathname: adminPages.workQueue.path, search: "?type=upcoming_pending_bookings" },
	},
	{
		id: "work-queue",
		label: "Open work queue",
		keywords: "tasks approvals",
		icon: adminPages.workQueue.icon,
		to: adminPages.workQueue.path,
	},
	{
		id: "appearance",
		label: "Open Appearance Preferences",
		keywords: "settings density contrast sidebar",
		icon: SlidersHorizontalIcon,
		action: "preferences",
	},
	{
		id: "ask-ai",
		label: "Ask AI",
		keywords: "insights generate report",
		icon: adminPages.aiInsights.icon,
		to: adminPages.aiInsights.path,
	},
	{
		id: "theme-light",
		label: "Use Light theme",
		keywords: "change theme appearance",
		icon: Sun03Icon,
		action: "theme",
		value: "light",
	},
	{
		id: "theme-dark",
		label: "Use Dark theme",
		keywords: "change theme appearance",
		icon: Moon02Icon,
		action: "theme",
		value: "dark",
	},
	{
		id: "theme-system",
		label: "Use System theme",
		keywords: "change theme appearance device",
		icon: ComputerIcon,
		action: "theme",
		value: "system",
	},
];

const pages = Object.entries(adminPages).map(([key, { path, ...page }]) => ({
	id: "page:" + key,
	to: path,
	...page,
}));

export function getLocalGroups(term, filter) {
	const words = term.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
	const matches = ({ label, keywords }) => {
		const target = (label + " " + keywords).toLocaleLowerCase();
		return words.every((word) => target.includes(word));
	};

	return [
		{
			type: "actions",
			label: "Quick actions",
			items: filter === "all" || filter === "actions" ? commands.filter(matches) : [],
		},
		{
			type: "pages",
			label: "Navigation",
			items: filter === "all" || filter === "pages" ? pages.filter(matches) : [],
		},
	].filter(({ items }) => items.length > 0);
}
