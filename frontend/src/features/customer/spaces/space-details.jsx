import { spacePrice } from "./space-card.jsx";
export function spaceDetailFields(space, t, language) {
	const rate = (value) => (value === null ? null : spacePrice(value, language));
	const fields = [
		["location", space.location],
		["hourly", rate(space.hourly)],
		["daily", rate(space.daily)],
		["capacity", space.capacity],
		["provider", space.provider],
		["amenities", space.amenities.join(" · ")],
	].filter(([, value]) => value !== null && value !== "" && value !== undefined);
	return fields.map(([key, value]) => [t("spacesDiscovery." + key), value]);
}
