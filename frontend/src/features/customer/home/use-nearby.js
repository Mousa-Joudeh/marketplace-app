import { useEffect, useState } from "react";

export function useNearby(section) {
	const [nearby, setNearby] = useState(() => typeof IntersectionObserver === "undefined");

	useEffect(() => {
		if (nearby) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) setNearby(true);
			},
			{ rootMargin: "600px 0px" },
		);
		observer.observe(section.current);
		return () => observer.disconnect();
	}, [nearby, section]);

	return nearby;
}
