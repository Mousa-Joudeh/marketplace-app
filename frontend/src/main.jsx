import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { captureCustomerVerification, scrubCustomerResetUrl } from "./features/auth/customer-reset-link.js";
import { capturePasswordResetLink } from "./features/auth/password-reset-link.js";
import { captureProviderAuthLink } from "./features/provider/identity/utils/provider-auth-links.js";
import { brand } from "./config/brand";
import "./styles/globals.css";

document.title = brand.name;

captureCustomerVerification(window.location, window.history);
scrubCustomerResetUrl(window.location, window.history);
capturePasswordResetLink(window.location, window.history);
captureProviderAuthLink(window.location, window.history);

void import("./app/app.jsx").then(({ App }) => {
	createRoot(document.getElementById("root")).render(
		<StrictMode>
			<App />
		</StrictMode>,
	);
});
