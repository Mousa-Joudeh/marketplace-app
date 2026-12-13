import { catalogKinds, catalogPaths, homepageSearchPath } from "../../config/customer-catalog.js";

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
			{ label: "creatives", to: homepageSearchPath("creatives") },
			{ label: "companies", to: homepageSearchPath("companies") },
			{ label: "becomeProvider", to: providerRegistration },
		],
	},
	{ label: "capture", items: [{ label: "about" }, { label: "howItWorks" }, { label: "help" }] },
	{ label: "legal", items: [{ label: "terms" }, { label: "privacy" }] },
];
