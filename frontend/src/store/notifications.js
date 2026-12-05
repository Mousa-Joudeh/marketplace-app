import { create } from "zustand";
import { Toast } from "@base-ui/react/toast";

export const toastManager = Toast.createToastManager();

export const useNotifications = create((set) => ({
	items: [],
	add(title, description) {
		const item = { id: crypto.randomUUID(), title, description, read: false };
		set((state) => ({ items: [item, ...state.items].slice(0, 30) }));
		toastManager.add({ title, description });
	},
	read: (id) =>
		set((state) => ({ items: state.items.map((item) => (item.id === id ? { ...item, read: true } : item)) })),
	clear: () => set({ items: [] }),
}));
