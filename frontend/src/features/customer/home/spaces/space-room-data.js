import daylight from "../../../../assets/images/customer-hero/portrait.webp";
import podcast from "../../../../assets/images/customer-hero/podcast.webp";
import tabletop from "../../../../assets/images/customer-hero/reels.webp";
import cyclorama from "../../../../assets/images/customer-spaces/cyclorama.webp";

// Editorial room types map to text search within public Spaces, not to catalog IDs.
export const spaceRooms = [
	{ id: "daylight", image: daylight },
	{ id: "cyclorama", image: cyclorama },
	{ id: "podcast", image: podcast },
	{ id: "tabletop", image: tabletop },
];

export function spaceSearchEntry(query) {
	return { category: "spaces", query };
}
