import { DiscoverySection } from "../discovery/discovery-section.jsx";
import { loadSpace, loadSpaces } from "../../spaces/marketplace-spaces.js";
import { spaceCardFields } from "../../spaces/space-card.jsx";
import { spaceDetailFields } from "../../spaces/space-details.jsx";
import { useSpaceFavorites } from "../../spaces/use-space-favorites.js";

async function loadListings(language, signal) {
	const { spaces, total } = await loadSpaces(language, signal);
	return { items: spaces, total };
}
export function SpacesDiscovery() {
	return (
		<DiscoverySection
			category="spaces"
			loadListings={loadListings}
			loadDetail={loadSpace}
			cardFields={spaceCardFields}
			detailFields={spaceDetailFields}
			useFavorites={useSpaceFavorites}
		/>
	);
}
