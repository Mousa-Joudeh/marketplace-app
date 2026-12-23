import {
	AiMagicIcon,
	Analytics01Icon,
	Briefcase01Icon,
	Calendar03Icon,
	Camera01Icon,
	CreditCardIcon,
	DashboardSquare02Icon,
	PackageIcon,
	Settings02Icon,
	StarIcon,
	Tag01Icon,
	Task01Icon,
	UserIcon,
	UserMultipleIcon,
	Video01Icon,
	WorkflowSquare01Icon,
} from "@hugeicons/core-free-icons";
import { ADMIN_HOME_PATH, ADMIN_PROFILE_PATH, ADMIN_SETTINGS_PATH } from "./admin-routes.js";

const page = (path, label, icon, keywords) => ({ path, label, icon, keywords });

export const adminPages = {
	overview: page(ADMIN_HOME_PATH, "Overview", DashboardSquare02Icon, "dashboard home metrics"),
	workQueue: page(ADMIN_HOME_PATH + "/work-queue", "Work queue", Task01Icon, "approval pending tasks"),
	providers: page(ADMIN_HOME_PATH + "/providers", "Providers", Briefcase01Icon, "vendor approvals studios"),
	users: page(ADMIN_HOME_PATH + "/users", "Users", UserMultipleIcon, "accounts customers people"),
	categories: page(ADMIN_HOME_PATH + "/categories", "Categories", Tag01Icon, "taxonomy catalog tags"),
	spaces: page(ADMIN_HOME_PATH + "/spaces", "Spaces", Camera01Icon, "studios venues locations"),
	services: page(ADMIN_HOME_PATH + "/services", "Services", Video01Icon, "production offerings"),
	packages: page(ADMIN_HOME_PATH + "/packages", "Packages", PackageIcon, "bundles catalog"),
	bookings: page(ADMIN_HOME_PATH + "/bookings", "Bookings", Calendar03Icon, "reservations appointments"),
	payments: page(ADMIN_HOME_PATH + "/payments", "Payments", CreditCardIcon, "transactions billing"),
	reviews: page(ADMIN_HOME_PATH + "/reviews", "Reviews", StarIcon, "ratings feedback moderation"),
	analytics: page(ADMIN_HOME_PATH + "/analytics", "Analytics", Analytics01Icon, "reports trends metrics"),
	aiInsights: page(ADMIN_HOME_PATH + "/ai-insights", "AI insights", AiMagicIcon, "intelligence reports analysis"),
	aiOperations: page(ADMIN_HOME_PATH + "/ai-operations", "AI operations", WorkflowSquare01Icon, "ai tools sessions"),

	profile: page(ADMIN_PROFILE_PATH, "Admin profile", UserIcon, "account identity"),
	privacy: page(
		ADMIN_HOME_PATH + "/customer-privacy",
		"Privacy requests",
		UserMultipleIcon,
		"customer export deletion",
	),
	settings: page(ADMIN_SETTINGS_PATH, "Settings", Settings02Icon, "appearance preferences accessibility"),
};

export const categoryCreatePath = adminPages.categories.path + "/new";

export const adminSidebarGroups = [
	["Overview", ["overview", "workQueue"]],
	["Marketplace management", ["providers", "users", "categories", "spaces", "services", "packages"]],
	["Transactions", ["bookings", "payments"]],
	["Community & moderation", ["reviews"]],
	["Insights & intelligence", ["analytics", "aiInsights", "aiOperations"]],
	["Administration", ["privacy", "settings"]],
];
