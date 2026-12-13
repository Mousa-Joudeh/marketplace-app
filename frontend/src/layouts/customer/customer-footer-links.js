export const providerRegistration = "/provider/register";

export const footerColumns = [
	{
		label: "explore",
		items: [
			{ label: "exploreAll", category: "all" },
			{ label: "spaces", category: "spaces" },
			{ label: "services", category: "services" },
			{ label: "packages", category: "packages" },
		],
	},
	{
		label: "people",
		items: [
			{ label: "creatives", category: "creatives" },
			{ label: "companies", category: "companies" },
			{ label: "becomeProvider", to: providerRegistration },
		],
	},
	{ label: "capture", items: [{ label: "about" }, { label: "howItWorks" }, { label: "help" }] },
	{ label: "legal", items: [{ label: "terms" }, { label: "privacy" }] },
];
