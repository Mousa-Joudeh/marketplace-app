import { DiscoverySection } from "../discovery/discovery-section.jsx";
import { loadService, loadServices } from "../../services/marketplace-services.js";

const labelOverrides = Object.fromEntries(
	["loading", "error", "empty", "gallery", "view", "close", "position", "previous", "next"].map((key) => [
		key,
		"servicesDiscovery." + key,
	]),
);

function cardFields(item, t, language) {
	const locale = language === "ar" ? "ar-JO" : "en-JO";
	const number = new Intl.NumberFormat(locale);
	const price =
		item.price !== null && item.currency === "JOD"
			? new Intl.NumberFormat(locale, {
					style: "currency",
					currency: item.currency,
					maximumFractionDigits: 2,
				}).format(item.price)
			: null;
	return [
		[item.unit === "hourly" ? "hourly" : item.unit === "session" ? "session" : "price", price],
		[
			"duration",
			item.duration > 0
				? t("servicesDiscovery.minutes", { count: item.duration, number: number.format(item.duration) })
				: null,
		],
		[
			"locationMode",
			item.locationMode
				? t("servicesDiscovery.modes." + item.locationMode, { defaultValue: item.locationMode })
				: null,
		],
	]
		.filter(([, value]) => value != null)
		.map(([label, value]) => [t("servicesDiscovery." + label), value]);
}

function previewFields(item, t, language) {
	const metadata = [
		["provider", item.provider],
		["availability", item.addOnOnly ? t("servicesDiscovery.addOnOnly") : null],
		["deliverables", item.deliverables],
		["scopeLimits", item.scopeLimits],
		["requirements", item.requirements],
	]
		.filter(([, value]) => typeof value === "string" && value.trim())
		.map(([label, value]) => [t("servicesDiscovery." + label), value]);
	return [...cardFields(item, t, language), ...metadata];
}

function detailFields(item, t, language) {
	const fields = cardFields(item, t, language);
	if (item.provider) fields.push([t("servicesDiscovery.provider"), item.provider]);
	if (item.addOnOnly) fields.push([t("servicesDiscovery.availability"), t("servicesDiscovery.addOnOnly")]);
	return fields;
}

export function ServicesDiscovery() {
	return (
		<DiscoverySection
			category="services"
			loadListings={loadServices}
			loadDetail={loadService}
			cardFields={cardFields}
			detailFields={detailFields}
			previewFields={previewFields}
			labelOverrides={labelOverrides}
		/>
	);
}
