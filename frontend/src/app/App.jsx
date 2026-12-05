import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router/dom";
import { createQueryClient } from "../lib/query/query-client.js";
import { PreferencesProvider } from "./providers/Preferences.jsx";
import { router } from "./router/admin-router.jsx";

const queryClient = createQueryClient();

export function App() {
	return (
		<PreferencesProvider>
			<QueryClientProvider client={queryClient}>
				<RouterProvider router={router} />
			</QueryClientProvider>
		</PreferencesProvider>
	);
}
