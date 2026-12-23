import {
	catalogKinds,
	catalogPaths,
	homepageSearchPath,
	providerDirectoryPaths,
} from "../../config/customer-catalog.js";

export const providerRegistration = "/provider/register";

export const footerColumns = [
	{
		label: "explore",
		items: [
			{ label: "exploreAll", to: homepageSearchPath() },
			...catalogKinds.map((kind) => ({ label: kind, to: catalogPaths[kind] })),
		],
	},
	{
		label: "people",
		items: [
			{ label: "creatives", to: providerDirectoryPaths.creatives },
			{ label: "companies", to: providerDirectoryPaths.companies },
			{ label: "becomeProvider", to: providerRegistration },
		],
	},
	{
		label: "capture",
		items: [
			{ label: "about", to: "/about" },
			{ label: "howItWorks", to: "/how-it-works" },
			{ label: "help", to: "/help" },
		],
	},
	{
		label: "legal",
		items: [
			{ label: "terms", to: "/terms" },
			{ label: "privacy", to: "/privacy" },
		],
	},
];
