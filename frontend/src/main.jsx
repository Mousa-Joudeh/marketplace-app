import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { capturePasswordResetLink } from "./features/auth/password-reset-link.js";
import { brand } from "./config/brand";
import "./styles/globals.css";

document.title = brand.name;

capturePasswordResetLink(window.location, window.history);

void import("./app/app.jsx").then(({ App }) => {
	createRoot(document.getElementById("root")).render(
		<StrictMode>
			<App />
		</StrictMode>,
	);
});
