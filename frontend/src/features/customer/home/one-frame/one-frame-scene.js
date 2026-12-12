import studio from "../../../../assets/images/customer-one-frame/studio-production.webp";

// Generated for local development. Replace the image, focal point, and regions together.
// Regions are [left, top, width, height], normalized to the displayed 4:3 plate.
export const oneFrameScene = {
	image: studio,
	focalPoint: [0.5, 0.5],
	stages: [
		{ id: "final", region: [0.02, 0.02, 0.96, 0.96] },
		{ id: "spaces", region: [0.02, 0.025, 0.63, 0.53] },
		{ id: "services", region: [0.59, 0.23, 0.4, 0.67] },
		{ id: "idea", region: [0.345, 0.412, 0.165, 0.225] },
		{ id: "packages", region: [0.07, 0.24, 0.89, 0.62] },
	],
};

export function oneFrameStage(top, height, viewport) {
	const travel = height - viewport;
	if (travel <= 0) return 0;
	const progress = Math.min(1, Math.max(0, -top / travel));
	const count = oneFrameScene.stages.length;
	return Math.min(count - 1, Math.floor(progress * count));
}
