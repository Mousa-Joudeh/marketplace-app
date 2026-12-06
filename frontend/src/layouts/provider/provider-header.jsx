import { useState } from "react";
import { Link, useMatches } from "react-router";
import { AppearancePreferencesSheet } from "@/features/settings/components/appearance-preferences-sheet";
import { AskAiLink, ThemeSwitcher } from "@/layouts/shared/shell-actions";
import { ShellHeader } from "@/layouts/shared/shell-chrome";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ProviderCommandPalette } from "@/features/search/components/provider-command-palette";
import { providerError } from "@/features/provider/identity/api/provider-identity.api.js";
import { useProviderAuthNavigation } from "@/features/provider/identity/hooks/use-provider-session.js";
import { ProviderMobileNavigation } from "./provider-sidebar.jsx";

import { Briefcase01Icon, FileValidationIcon, LockPasswordIcon } from "@hugeicons/core-free-icons";
import { ShellAccountMenu } from "@/layouts/shared/shell-account-menu";
import { ProviderOperationalAlerts } from "./provider-operational-alerts.jsx";

const accountLinks = [
	{ to: "/provider/profile", label: "Business Profile", icon: Briefcase01Icon },
	{ to: "/provider/account/security", label: "Account Security", icon: LockPasswordIcon },
	{ to: "/provider/onboarding", label: "Application Status", icon: FileValidationIcon },
];

function safeAvatar(value) {
	if (typeof value !== "string" || !value.trim()) return undefined;
	try {
		const url = new URL(value, window.location.origin);
		if (
			!url.username &&
			!url.password &&
			url.origin === window.location.origin &&
			["http:", "https:"].includes(url.protocol)
		)
			return url.href;
	} catch {
		return undefined;
	}
}

function ProviderAccount({ user }) {
	const { signOut } = useProviderAuthNavigation();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const name = user.name?.trim() || "Provider";

	async function logout() {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			await signOut();
		} catch (failure) {
			setError(providerError(failure));
		} finally {
			setBusy(false);
		}
	}

	return (
		<ShellAccountMenu
			label="Provider account"
			name={name}
			email={typeof user.email === "string" ? user.email.trim() : ""}
			role="Provider"
			avatar={safeAvatar(user.avatar_path)}
			links={accountLinks}
			onSignOut={logout}
			busy={busy}
			error={error}
			compactMobile
		/>
	);
}

export function ProviderHeader({ user, control, queue, onDenied, businessName, approvalStatus }) {
	const [appearanceOpen, setAppearanceOpen] = useState(false);
	const label = useMatches()
		.map(({ handle }) => handle?.providerLabel)
		.filter(Boolean)
		.at(-1);
	return (
		<ShellHeader
			before={
				<a
					href="#provider-content"
					className="bg-background sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:p-2"
				>
					Skip to content
				</a>
			}
			mobile={
				<ProviderMobileNavigation
					businessName={businessName}
					approvalStatus={approvalStatus}
				/>
			}
			compactMobile
			control={control}
			breadcrumbs={
				<Breadcrumb
					aria-label="Breadcrumb"
					className="hidden min-w-0 md:block"
				>
					<BreadcrumbList className="min-w-0 flex-nowrap">
						<BreadcrumbItem className="hidden shrink-0 sm:inline-flex">
							<BreadcrumbLink render={<Link to="/provider/overview" />}>Workspace</BreadcrumbLink>
						</BreadcrumbItem>
						<BreadcrumbSeparator className="hidden sm:block">/</BreadcrumbSeparator>
						<BreadcrumbItem className="min-w-0">
							<BreadcrumbPage className="text-primary truncate font-medium">{label}</BreadcrumbPage>
						</BreadcrumbItem>
					</BreadcrumbList>
				</Breadcrumb>
			}
			toolsLabel="Provider tools"
		>
			<ProviderCommandPalette
				accountId={user.id}
				onDenied={onDenied}
				onOpenPreferences={() => setAppearanceOpen(true)}
			/>
			<AskAiLink
				to="/provider/ai"
				compactMobile
			/>
			<ThemeSwitcher />
			<AppearancePreferencesSheet
				open={appearanceOpen}
				onOpenChange={setAppearanceOpen}
			/>
			<ProviderOperationalAlerts
				accountId={user.id}
				queue={queue}
				onDenied={onDenied}
			/>
			<ProviderAccount user={user} />
		</ShellHeader>
	);
}
