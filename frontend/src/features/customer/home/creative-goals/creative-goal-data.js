import product from "../../../../assets/images/customer-hero/product.webp";
import reels from "../../../../assets/images/customer-hero/reels.webp";
import film from "../../../../assets/images/customer-hero/film.webp";
import portrait from "../../../../assets/images/customer-hero/portrait.webp";
import podcast from "../../../../assets/images/customer-hero/podcast.webp";

export const goalInterval = 8000;

export const goals = [
	{
		id: "product",
		image: product,
		crop: "50% 54%",
		resources: [
			["spaces", "studio"],
			["services", "photography"],
			["creatives", "photographer"],
		],
	},
	{
		id: "social",
		image: reels,
		crop: "50% 48%",
		resources: [
			["spaces", "studio"],
			["services", "video"],
			["creatives", "videographer"],
		],
	},
	{
		id: "film",
		image: film,
		crop: "54% 47%",
		resources: [
			["spaces", "location"],
			["services", "production"],
			["creatives", "videographer"],
		],
	},
	{
		id: "portrait",
		image: portrait,
		crop: "52% 61%",
		resources: [
			["spaces", "daylight"],
			["services", "portrait"],
			["creatives", "photographer"],
		],
	},
	{
		id: "podcast",
		image: podcast,
		crop: "50% 48%",
		resources: [
			["spaces", "podcast"],
			["services", "audio"],
			["packages", "podcast"],
		],
	},
	{
		id: "campaign",
		image: product,
		crop: "100% 75%",
		zoom: 1.38,
		resources: [
			["services", "production"],
			["packages", "campaign"],
			["companies", "creative"],
		],
	},
];

export function wrapGoal(index) {
	return (index + goals.length) % goals.length;
}
