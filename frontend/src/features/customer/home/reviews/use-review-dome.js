import { useEffect, useRef, useState } from "react";

export function domePositions(count) {
	const columns = Math.max(4, Math.ceil(count / 4));
	const rows = Math.ceil(count / columns);
	return Array.from({ length: count }, (_, index) => {
		const row = Math.floor(index / columns);
		const column = index % columns;
		return { yaw: (column + (row % 2) * 0.5) * (360 / columns), pitch: (row - (rows - 1) / 2) * 24 };
	});
}

export function useReviewDome(stage, sphere, reduced, paused, expanded) {
	const rotation = useRef({ yaw: 0, pitch: 0, vx: 0, vy: 0 });
	const gesture = useRef(null);
	const suppressClick = useRef(false);
	const [focused, setFocused] = useState(false);

	function paint() {
		const { yaw, pitch } = rotation.current;
		sphere.current?.style.setProperty("--yaw", yaw + "deg");
		sphere.current?.style.setProperty("--pitch", pitch + "deg");
	}

	useEffect(() => {
		const root = stage.current;
		let visible = false;
		let frame = 0;
		let previous = 0;
		let mediaTime = -Infinity;
		const videos = [...root.querySelectorAll("video[data-dome-video]")];
		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
		});
		observer.observe(root);

		function tick(now) {
			const elapsed = Math.min(34, now - (previous || now));
			previous = now;
			const running = visible && !document.hidden && !expanded;
			if (running && !reduced && !gesture.current && !focused) {
				const angles = rotation.current;
				const decay = Math.pow(0.91, elapsed / 16);
				angles.vx *= decay;
				angles.vy *= decay;
				angles.yaw =
					(angles.yaw + angles.vx * elapsed + (paused || root.matches(":hover") ? 0 : elapsed * 0.003)) % 360;
				angles.pitch = Math.max(-24, Math.min(24, angles.pitch + angles.vy * elapsed));
				const element = sphere.current;
				element?.style.setProperty("--yaw", angles.yaw + "deg");
				element?.style.setProperty("--pitch", angles.pitch + "deg");
			}
			if (videos.length && now - mediaTime > 250) {
				mediaTime = now;
				const { yaw } = rotation.current;
				let playing = 0;
				for (const video of videos) {
					const facing = Math.cos(((Number(video.dataset.domeVideo) + yaw) * Math.PI) / 180) > 0.78;
					const bounds = video.getBoundingClientRect();
					const onscreen =
						bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0 && bounds.left < innerWidth;
					if (running && !reduced && facing && onscreen && playing < 2) {
						playing++;
						if (video.paused) video.play().catch(() => {});
					} else video.pause();
				}
			}
			frame = requestAnimationFrame(tick);
		}
		const stopVideos = () => {
			if (document.hidden) videos.forEach((video) => video.pause());
		};
		document.addEventListener("visibilitychange", stopVideos);
		frame = requestAnimationFrame(tick);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			document.removeEventListener("visibilitychange", stopVideos);
			videos.forEach((video) => video.pause());
		};
	}, [stage, sphere, reduced, paused, expanded, focused]);

	function onPointerDown(event) {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick.current = false;
		rotation.current.vx = rotation.current.vy = 0;
		gesture.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			time: event.timeStamp,
			active: false,
		};
	}

	function onPointerMove(event) {
		const drag = gesture.current;
		if (drag?.id !== event.pointerId) return;
		const dx = event.clientX - drag.x;
		const dy = event.clientY - drag.y;
		if (!drag.active) {
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
			if (event.pointerType !== "mouse" && Math.abs(dy) >= Math.abs(dx)) {
				gesture.current = null;
				return;
			}
			drag.active = true;
			suppressClick.current = true;
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		const angles = rotation.current;
		const elapsed = Math.max(16, event.timeStamp - drag.time);
		angles.yaw = (angles.yaw + dx * 0.28) % 360;
		const pitch = event.pointerType === "mouse" ? -dy * 0.14 : 0;
		angles.pitch = Math.max(-24, Math.min(24, angles.pitch + pitch));
		angles.vx = Math.max(-0.3, Math.min(0.3, (dx * 0.28) / elapsed));
		angles.vy = pitch / elapsed;
		Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp });
		paint();
	}

	function finish(event) {
		if (gesture.current?.id !== event.pointerId) return;
		if (event.type === "pointercancel" || event.timeStamp - gesture.current.time > 120)
			rotation.current.vx = rotation.current.vy = 0;
		gesture.current = null;
	}

	function face(position) {
		Object.assign(rotation.current, { yaw: -position.yaw, pitch: -position.pitch, vx: 0, vy: 0 });
		paint();
	}

	return { onPointerDown, onPointerMove, finish, suppressClick, face, setFocused };
}
