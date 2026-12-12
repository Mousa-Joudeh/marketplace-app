const images = import.meta.glob("../../../../assets/images/customer-production-packages/*/*.webp", {
	eager: true,
	import: "default",
	query: "?url&no-inline",
});

function packageExample(id, layers) {
	const image = (name) => images[`../../../../assets/images/customer-production-packages/${id}/${name}.webp`];
	return { id, layers: layers.map(image), final: image("final-scene") };
}

export const examples = [
	packageExample("brand-campaign", ["creative-direction", "photography", "video-production"]),
	packageExample("product-launch", ["product-studio", "product-photography", "lighting-setup"]),
	packageExample("wedding-production", ["photography", "cinematography", "editing"]),
	packageExample("social-media-production", ["content-creation", "reels-production", "post-production"]),
	packageExample("podcast-production", ["recording-setup", "audio-equipment", "editing"]),
];

export function nextPackage(index) {
	return (index + 1) % examples.length;
}
