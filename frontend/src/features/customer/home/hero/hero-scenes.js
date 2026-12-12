import product from "../../../../assets/images/customer-hero/product.webp";
import reels from "../../../../assets/images/customer-hero/reels.webp";
import film from "../../../../assets/images/customer-hero/film.webp";
import portrait from "../../../../assets/images/customer-hero/portrait.webp";
import podcast from "../../../../assets/images/customer-hero/podcast.webp";

export const sceneInterval = 4000;

export const heroScenes = [
	{ id: "product", image: product, aspect: [1, 1], stretch: 100, light: "#98412b", subject: [0.53, 0.5, 0.7] },
	{ id: "reels", image: reels, aspect: [9, 16], stretch: 84, light: "#d29162", subject: [0.57, 0.63, 0.63] },
	{ id: "film", image: film, aspect: [16, 9], stretch: 106, light: "#256f91", subject: [0.59, 0.49, 0.58] },
	{ id: "portrait", image: portrait, aspect: [4, 5], stretch: 91, light: "#b6956e", subject: [0.58, 0.6, 0.66] },
	{ id: "podcast", image: podcast, aspect: [3, 2], stretch: 98, light: "#a75432", subject: [0.5, 0.5, 0.59] },
];

export function wrapScene(index) {
	return (index + heroScenes.length) % heroScenes.length;
}
