export function spacePrice(value, language) {
	return new Intl.NumberFormat(language === "ar" ? "ar-JO" : "en-JO", {
		style: "currency",
		currency: "JOD",
		maximumFractionDigits: 2,
	}).format(value);
}

export function spaceCardFields(space, t, language) {
	const rate = space.hourly ?? space.daily;
	return [
		[space.hourly === null ? "daily" : "hourly", rate === null ? null : spacePrice(rate, language)],
		["capacity", space.capacity],
		["location", space.location],
	]
		.filter(([, v]) => v !== null && v !== "")
		.map(([key, v]) => [t("spacesDiscovery." + key), v]);
}
