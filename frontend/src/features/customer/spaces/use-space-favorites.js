import { useEffect, useRef, useState } from "react";
import { changeSpaceFavorite, loadSpaceCustomer, loadSpaceFavorites } from "./marketplace-spaces.js";

export function useSpaceFavorites(enabled) {
	const [snapshot, setSnapshot] = useState(null);
	const [busy, setBusy] = useState(null);
	const [error, setError] = useState(false);
	const operation = useRef(null);

	useEffect(() => {
		if (!enabled) return;
		let read;
		async function refresh() {
			read?.abort();
			operation.current?.abort();
			setSnapshot(null);
			const controller = new AbortController();
			read = controller;
			try {
				const customer = await loadSpaceCustomer(controller.signal);
				if (!customer || controller.signal.aborted) return;
				const ids = await loadSpaceFavorites(controller.signal);
				if (!controller.signal.aborted && ids) setSnapshot({ customer, ids });
			} catch {
				// Public discovery is independent of the authenticated Favorites API.
			}
		}
		refresh();
		window.addEventListener("focus", refresh);
		return () => {
			read?.abort();
			operation.current?.abort();
			window.removeEventListener("focus", refresh);
		};
	}, [enabled]);

	async function toggle(id) {
		if (!snapshot || operation.current) return;
		const controller = new AbortController();
		operation.current = controller;
		setBusy(id);
		setError(false);
		const saved = snapshot.ids.has(id);
		try {
			await changeSpaceFavorite(id, saved, snapshot.customer, controller.signal);
			if (!controller.signal.aborted) {
				setSnapshot((current) => {
					if (current?.customer !== snapshot.customer) return current;
					const ids = new Set(current.ids);
					if (saved) ids.delete(id);
					else ids.add(id);
					return { ...current, ids };
				});
			}
		} catch {
			if (!controller.signal.aborted) setError(true);
		} finally {
			operation.current = null;
			setBusy(null);
		}
	}

	return { ids: enabled ? snapshot?.ids : null, busy, error, toggle };
}
