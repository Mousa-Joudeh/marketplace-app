import { useEffect, useRef } from "react";
import { Settings02Icon, UserIcon } from "@hugeicons/core-free-icons";
import { ADMIN_APPEARANCE_PATH, ADMIN_PROFILE_PATH } from "@/config/admin-routes";
import { useSession, useSignOut } from "@/features/auth";
import { toastManager } from "@/store/notifications";
import { ShellAccountMenu } from "@/layouts/shared/shell-account-menu";

const links = [
	{ to: ADMIN_PROFILE_PATH, label: "Profile", icon: UserIcon },
	{ to: ADMIN_APPEARANCE_PATH, label: "Settings", icon: Settings02Icon },
];

export function AdminProfileDropdown() {
	const { data } = useSession();
	const { logout, busy, error } = useSignOut();
	const isOpen = useRef(false);
	const name = data?.name?.trim();
	const email = typeof data?.email === "string" ? data.email.trim() : "";

	useEffect(() => {
		if (error && !isOpen.current) {
			toastManager.add({ title: "Could not sign out", description: "Please try again." });
		}
	}, [error]);

	return (
		<ShellAccountMenu
			label="Admin account"
			name={name}
			email={email}
			role={data.role}
			avatar={data.avatar_path}
			links={links}
			onOpenChange={(open) => {
				isOpen.current = open;
			}}
			onSignOut={logout}
			busy={busy}
			error={error ? "Could not sign out. Please try again." : ""}
		/>
	);
}
