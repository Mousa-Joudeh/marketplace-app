import { PageHeading } from "@/components/layout/page-heading";
import { createBrowserRouter, Link } from "react-router";
import { SettingsPage } from "@/pages/admin/settings-page";
import { AdminLayout } from "@/layouts/admin/admin-layout";
import { adminPages, categoryCreatePath } from "@/config/admin-navigation";
import {
	ADMIN_FORGOT_PASSWORD_PATH,
	ADMIN_HOME_PATH,
	ADMIN_MFA_PATH,
	ADMIN_RESET_PASSWORD_PATH,
	ADMIN_SIGN_IN_PATH,
} from "@/config/admin-routes";
import { ForgotPasswordPage } from "@/pages/admin/auth/forgot-password-page";
import { MfaPage } from "@/pages/admin/auth/mfa-page";
import { ResetPasswordPage } from "@/pages/admin/auth/reset-password-page";
import { SignInPage } from "@/pages/admin/auth/sign-in-page";
import { RequireAdmin } from "./guards/require-admin";
import { resolveAdminDestination, resolveAdminReturnUrl } from "./admin-return-url";
import { WorkQueuePage } from "@/features/dashboard/operations";
import { resources } from "@/features/resources/resources";
import { customerRoutes } from "./customer-routes.jsx";
import { providerRoutes } from "./provider-routes.jsx";

const breadcrumb = (label) => ({ breadcrumb: label });
const pageRoute = (key) => ({ path: adminPages[key].path, handle: breadcrumb(adminPages[key].label) });

const resourceRoutes = Object.keys(resources).flatMap((kind) => [
	{
		...pageRoute(kind),
		lazy: async () => {
			const { ResourceList } = await import("@/features/resources/resource-list");
			return {
				Component: () => (
					<ResourceList
						key={kind}
						kind={kind}
					/>
				),
			};
		},
	},
	{
		path: adminPages[kind].path + "/:id",
		handle: breadcrumb(adminPages[kind].label),
		lazy: async () => {
			const { ResourceDetail } = await import("@/features/resources/resource-detail");
			return { Component: () => <ResourceDetail kind={kind} /> };
		},
	},
]);

async function reports(operations) {
	const { ReportsPage } = await import("@/features/analytics/reports");
	return { Component: () => <ReportsPage operations={operations} /> };
}

const protectedRoutes = [
	{
		Component: RequireAdmin,
		HydrateFallback: AdminRoutePending,
		children: [
			{
				path: adminPages.overview.path,
				Component: AdminShellRoute,
				children: [
					{
						index: true,
						handle: breadcrumb(adminPages.overview.label),
						lazy: async () => {
							const { OverviewPage } = await import("@/pages/admin/overview-page");
							return { Component: () => <OverviewPage resolveDestination={resolveSearchPath} /> };
						},
					},
					{ ...pageRoute("workQueue"), Component: WorkQueuePage },

					{ ...pageRoute("analytics"), lazy: () => reports(false) },
					{ ...pageRoute("aiOperations"), lazy: () => reports(true) },
					{
						...pageRoute("aiInsights"),
						lazy: async () => ({
							Component: (await import("@/features/analytics/reports")).InsightsPage,
						}),
					},
					{
						path: categoryCreatePath,
						handle: breadcrumb(adminPages.categories.label),
						lazy: async () => ({
							Component: (await import("@/features/resources/resource-detail")).CategoryCreate,
						}),
					},
					...resourceRoutes,
					{
						...pageRoute("privacy"),
						lazy: async () => ({
							Component: (await import("../../pages/admin/customer-privacy.jsx")).Component,
						}),
					},
					{ ...pageRoute("settings"), Component: SettingsPage },
					{ path: "*", Component: NotFoundPage, handle: breadcrumb("Page not found") },
				],
			},
		],
	},
];

function resolveReturnUrl(value) {
	return resolveAdminReturnUrl(value, protectedRoutes);
}

function resolveSearchPath(path) {
	return resolveAdminDestination(path, protectedRoutes);
}

function AdminShellRoute() {
	return <AdminLayout resolveSearchPath={resolveSearchPath} />;
}

function AdminSignInRoute() {
	return <SignInPage resolveReturnUrl={resolveReturnUrl} />;
}

function AdminMfaRoute() {
	return <MfaPage resolveReturnUrl={resolveReturnUrl} />;
}

export const router = createBrowserRouter([
	customerRoutes,
	{ path: ADMIN_RESET_PASSWORD_PATH, Component: ResetPasswordPage },
	{ path: ADMIN_SIGN_IN_PATH, Component: AdminSignInRoute },
	{ path: ADMIN_MFA_PATH, Component: AdminMfaRoute },
	{ path: ADMIN_FORGOT_PASSWORD_PATH, Component: ForgotPasswordPage },
	...providerRoutes,
	...protectedRoutes,
	{
		path: "*",
		element: null,
		loader: () => {
			throw new Response(null, { status: 404, statusText: "Not Found" });
		},
		ErrorBoundary: () => <p role="alert">Page not found.</p>,
	},
]);

function AdminRoutePending() {
	return (
		<p
			className="text-muted-foreground p-6 text-sm"
			role="status"
		>
			Loading dashboard…
		</p>
	);
}

function NotFoundPage() {
	return (
		<section className="space-y-4">
			<PageHeading
				title="Page not found"
				description="This address does not match a page in the dashboard."
			/>
			<Link
				to={ADMIN_HOME_PATH}
				className="text-primary underline underline-offset-4"
			>
				Back to home
			</Link>
		</section>
	);
}
