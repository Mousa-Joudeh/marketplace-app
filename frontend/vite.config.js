import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const frontendDir = fileURLToPath(new URL(".", import.meta.url));
const backendRoutes = [
	"/api",
	"/sanctum",
	"/login",
	"/register",
	"/logout",
	"/two-factor-challenge",
	"/forgot-password",
	"/reset-password",
	"/email/verify",
	"/customer/email/verify",
	"/email/verification-notification",
	"/user/profile-information",
	"/user/password",
	"/user/confirm-password",
	"/user/confirmed-two-factor-authentication",
	"/user/two-factor-authentication",
	"/user/two-factor-qr-code",
	"/user/two-factor-secret-key",
	"/user/two-factor-recovery-codes",
];

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, frontendDir);
	const backend = new URL(env.VITE_BACKEND_URL || "http://127.0.0.1:8000");
	const basePath = backend.pathname.replace(/\/+$/, "");

	return {
		plugins: [react(), tailwindcss()],
		server: {
			proxy: Object.fromEntries(
				backendRoutes.map((path) => [
					"^" + path + "(?:/|\\?|$)",
					{
						target: backend.origin,
						changeOrigin: true,
						rewrite: (requestPath) => basePath + requestPath,
						bypass: (request) =>
							request.headers.accept?.includes("text/html") ? "/index.html" : undefined,
					},
				]),
			),
		},
		resolve: {
			alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
		},
	};
});
