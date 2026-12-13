import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { request } from "../../../../../services/api/client.js";
import { loadReviews, reviewVariant } from "../marketplace-reviews.js";
import { ReviewPill } from "../review-pill.jsx";
import { domePositions } from "../use-review-dome.js";

vi.mock("../../../../../services/api/client.js", () => ({ request: vi.fn() }));

it("loads bounded public reviews, deduplicates and excludes private and unsupported fields", async () => {
	request
		.mockReset()
		.mockResolvedValueOnce({ last_page: 1, data: [{ slug: "studio", display_name: "Studio" }] })
		.mockResolvedValueOnce({
			data: [
				{
					id: "1",
					comment: "النص الأصلي",
					rating: 5,
					is_anonymous: true,
					author: "Private",
					media: [{ url: "/private" }],
				},
				{ id: "1", comment: "Duplicate", rating: 5 },
				{ id: "3", comment: "Invalid", rating: 6 },
			],
		});
	expect(await loadReviews()).toEqual([
		{
			id: "1",
			comment: "النص الأصلي",
			rating: 5,
			date: undefined,
			provider: "Studio",
			anonymous: true,
			media: [],
		},
	]);
	expect(request).toHaveBeenCalledTimes(2);
	expect(request.mock.calls[1][0]).toBe("/api/marketplace/providers/studio/reviews?per_page=6");
});

it("assigns one spherical position per distinct review", () => {
	const positions = domePositions(36);
	expect(positions).toHaveLength(36);
	expect(new Set(positions.map(JSON.stringify)).size).toBe(36);
	expect(new Set(positions.map(({ pitch }) => pitch)).size).toBe(4);
});

it("renders isolated text, photo and muted-video variants with only supported controls", () => {
	const base = {
		id: "fixture",
		comment: "Review fixture",
		rating: 4,
		anonymous: true,
		author: "Hidden",
		avatar: "/hidden",
	};
	const render = (review) =>
		renderToStaticMarkup(createElement(ReviewPill, { review, label: (key) => key, reduced: true }));
	const text = render(base);
	expect(text).toContain('data-variant="text"');
	expect(text).not.toMatch(/<img|<video|Hidden|aria-label="unmute"/);
	const photo = {
		...base,
		media: [
			{ type: "photo", url: "/fixture/photo.webp" },
			{ type: "photo", url: "/fixture/second.webp" },
		],
	};
	expect(reviewVariant(photo)).toBe("photo");
	expect(render(photo)).toMatch(/<img[^>]+fixture\/photo/);
	expect(render(photo)).not.toContain('aria-label="unmute"');
	const video = { ...base, media: [{ type: "video", url: "/fixture/video.mp4", poster: "/fixture/poster.webp" }] };
	expect(reviewVariant(video)).toBe("video");
	expect(render(video)).toMatch(/<video[^>]+muted/);
	expect(render(video)).toContain('aria-label="unmute"');
	expect(render({ ...base, listing: { name: "Fixture space", type: "spaces", href: "/spaces/fixture" } })).toContain(
		'href="/spaces/fixture"',
	);
	expect(render({ ...base, listing: { name: "Unavailable", href: "//other.test/space" } })).not.toContain("href=");
});
