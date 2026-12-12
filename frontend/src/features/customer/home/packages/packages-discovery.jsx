import { DiscoverySection } from "../discovery/discovery-section.jsx";
import { loadPackage, loadPackages } from "../../packages/marketplace-packages.js";

const labelOverrides = Object.fromEntries(
	["loading", "error", "empty", "gallery", "view", "close", "position", "previous", "next"].map((key) => [
		key,
		"packagesDiscovery." + key,
	]),
);

function labeledFields(t, fields) {
	return fields
		.filter(([, value]) => value != null && String(value).trim())
		.map(([key, value]) => [t("packagesDiscovery." + key), value]);
}

function cardFields(item, t, language) {
	const locale = language === "ar" ? "ar-JO" : "en-JO";
	const number = new Intl.NumberFormat(locale);
	return labeledFields(t, [
		[
			"price",
			item.price === null
				? null
				: new Intl.NumberFormat(locale, {
						style: "currency",
						currency: "JOD",
						maximumFractionDigits: 2,
					}).format(item.price),
		],
		[
			"duration",
			item.duration > 0 ? t("packagesDiscovery.minutes", { number: number.format(item.duration) }) : null,
		],
		["participants", item.participants > 0 ? number.format(item.participants) : null],
	]);
}

function detailFields(item, t, language) {
	return [...cardFields(item, t, language), ...labeledFields(t, [["provider", item.provider]])];
}

function previewFields(item, t, language) {
	return [
		...detailFields(item, t, language),
		...labeledFields(t, [
			["deliverables", item.deliverables],
			["scopeLimits", item.scopeLimits],
			["requirements", item.requirements],
		]),
	];
}

export function PackagesDiscovery() {
	return (
		<DiscoverySection
			category="packages"
			loadListings={loadPackages}
			loadDetail={loadPackage}
			cardFields={cardFields}
			detailFields={detailFields}
			previewFields={previewFields}
			labelOverrides={labelOverrides}
		/>
	);
}
