import { PageHeading } from "@/components/layout/page-heading";
import { createBrowserRouter, Link } from "react-router";
import { adminPages, categoryCreatePath } from "@/config/admin-navigation";
import {
	ADMIN_FORGOT_PASSWORD_PATH,
	ADMIN_HOME_PATH,
	ADMIN_MFA_PATH,
	ADMIN_RESET_PASSWORD_PATH,
	ADMIN_SIGN_IN_PATH,
} from "@/config/admin-routes";
import { resolveAdminDestination, resolveAdminReturnUrl } from "./admin-return-url";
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
		lazy: async () => ({ Component: (await import("./guards/require-admin")).RequireAdmin }),
		HydrateFallback: AdminRoutePending,
		children: [
			{
				path: adminPages.overview.path,
				lazy: async () => {
					const { AdminLayout } = await import("@/layouts/admin/admin-layout");
					return { Component: () => <AdminLayout resolveSearchPath={resolveSearchPath} /> };
				},
				children: [
					{
						index: true,
						handle: breadcrumb(adminPages.overview.label),
						lazy: async () => {
							const { OverviewPage } = await import("@/pages/admin/overview-page");
							return { Component: () => <OverviewPage resolveDestination={resolveSearchPath} /> };
						},
					},
					{
						...pageRoute("workQueue"),
						lazy: async () => ({
							Component: (await import("@/features/dashboard/operations")).WorkQueuePage,
						}),
					},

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
					{
						...pageRoute("settings"),
						lazy: async () => ({ Component: (await import("@/pages/admin/settings-page")).SettingsPage }),
					},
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

export const router = createBrowserRouter([
	customerRoutes,
	{
		path: ADMIN_RESET_PASSWORD_PATH,
		lazy: async () => ({ Component: (await import("@/pages/admin/auth/reset-password-page")).ResetPasswordPage }),
	},
	{
		path: ADMIN_SIGN_IN_PATH,
		lazy: async () => {
			const { SignInPage } = await import("@/pages/admin/auth/sign-in-page");
			return { Component: () => <SignInPage resolveReturnUrl={resolveReturnUrl} /> };
		},
	},
	{
		path: ADMIN_MFA_PATH,
		lazy: async () => {
			const { MfaPage } = await import("@/pages/admin/auth/mfa-page");
			return { Component: () => <MfaPage resolveReturnUrl={resolveReturnUrl} /> };
		},
	},
	{
		path: ADMIN_FORGOT_PASSWORD_PATH,
		lazy: async () => ({ Component: (await import("@/pages/admin/auth/forgot-password-page")).ForgotPasswordPage }),
	},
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
