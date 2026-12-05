import { useState } from "react";

export function useCommandSelection(items, context, getOptionId, execute) {
	const [selection, setSelection] = useState(null);
	const index = selection?.context === context ? items.findIndex(({ id }) => id === selection.id) : -1;
	const activeIndex = index < 0 && items.length ? 0 : index;

	function select(item) {
		setSelection(item ? { id: item.id, context } : null);
	}

	function onKeyDown(event) {
		if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (activeIndex < 0) return;

		if (event.key === "Enter") {
			event.preventDefault();
			execute(items[activeIndex]);
		} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			const direction = event.key === "ArrowDown" ? 1 : -1;
			const next = (activeIndex + direction + items.length) % items.length;
			select(items[next]);
			document.getElementById(getOptionId(next))?.scrollIntoView({ block: "nearest" });
		}
	}

	return { activeIndex, onKeyDown, select };
}
