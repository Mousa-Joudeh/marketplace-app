import photography from "../../../../assets/images/customer-services/photography.webp";
import video from "../../../../assets/images/customer-services/video.webp";
import sound from "../../../../assets/images/customer-services/sound.webp";
import lighting from "../../../../assets/images/customer-services/lighting.webp";
import editing from "../../../../assets/images/customer-services/editing.webp";
import artDirection from "../../../../assets/images/customer-services/art-direction.webp";
import motionGraphics from "../../../../assets/images/customer-services/motion-graphics.webp";

// Generated development photography. Replace each image and focal point independently.
export const serviceCrafts = [
	{ id: "photography", image: photography, focalPoint: "50% 50%", scale: 1 },
	{ id: "video", image: video, focalPoint: "50% 48%", scale: 1.1 },
	{ id: "sound", image: sound, focalPoint: "50% 52%", scale: 1.25 },
	{ id: "lighting", image: lighting, focalPoint: "50% 44%", scale: 1.14 },
	{ id: "editing", image: editing, focalPoint: "50% 49%", scale: 1.9 },
	{ id: "artDirection", image: artDirection, focalPoint: "50% 53%", scale: 1.04 },
	{ id: "motionGraphics", image: motionGraphics, focalPoint: "50% 48%", scale: 1.18 },
];

export function craftSearchEntry(query) {
	return { category: "services", query };
}
