import { ReviewList } from "../listing-details/listing-reviews.jsx";
import { loadReviews } from "./provider-profile-api.js";
export function ProviderReviews({ slug, t, language }) {
	return (
		<ReviewList
			heading={t("canvas.reviews")}
			t={t}
			language={language}
			queryKey={["provider-reviews", slug]}
			load={(rating, page, signal) => loadReviews(slug, rating, page, signal)}
		/>
	);
}
