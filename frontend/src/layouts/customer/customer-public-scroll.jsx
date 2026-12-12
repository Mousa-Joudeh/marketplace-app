import { useEffect, useSyncExternalStore } from "react";
import { ReactLenis, useLenis } from "lenis/react";
import "./customer-public-scroll.module.css";

const reducedMotion = "(prefers-reduced-motion: reduce)";
const modal = '[role="dialog"][data-open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
const options = {
	autoRaf: true,
	lerp: 0.16,
	syncTouch: false,
	allowNestedScroll: true,
	stopInertiaOnNavigate: true,
	prevent: (node) => node.matches(`${modal}, [data-goal-interactive], [data-dragging]`),
};

function shouldReduceMotion() {
	return window.matchMedia(reducedMotion).matches || document.documentElement.classList.contains("reduce-motion");
}

function subscribeToMotion(callback) {
	const media = window.matchMedia(reducedMotion);
	const observer = new MutationObserver(callback);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
	media.addEventListener("change", callback);
	return () => {
		observer.disconnect();
		media.removeEventListener("change", callback);
	};
}

function NativeScrollIntegration() {
	const lenis = useLenis();
	useEffect(() => {
		if (!lenis) return;
		function syncLock() {
			const locked = document.body.style.overflow === "hidden" || Boolean(document.querySelector(modal));
			if (locked && !lenis.isStopped) lenis.stop();
			if (!locked && lenis.isStopped) lenis.start();
		}
		const observer = new MutationObserver(syncLock);
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["aria-modal", "data-open"],
		});
		const overflowObserver = new MutationObserver(syncLock);
		overflowObserver.observe(document.body, { attributes: true, attributeFilter: ["style"] });
		syncLock();

		function reconcileNativeScroll() {
			if (lenis.isScrolling === "smooth" && Math.abs(lenis.actualScroll - lenis.animatedScroll) > 1)
				lenis.reset();
		}
		function resetInertia() {
			if (!lenis.isStopped) lenis.reset();
		}
		window.addEventListener("scroll", reconcileNativeScroll, { passive: true });
		window.addEventListener("popstate", resetInertia);
		window.addEventListener("hashchange", resetInertia);
		return () => {
			observer.disconnect();
			overflowObserver.disconnect();
			window.removeEventListener("scroll", reconcileNativeScroll);
			window.removeEventListener("popstate", resetInertia);
			window.removeEventListener("hashchange", resetInertia);
		};
	}, [lenis]);
	return null;
}

export function CustomerPublicScroll() {
	const reduced = useSyncExternalStore(subscribeToMotion, shouldReduceMotion, () => true);
	return reduced ? null : (
		<ReactLenis
			root
			options={options}
		>
			<NativeScrollIntegration />
		</ReactLenis>
	);
}
