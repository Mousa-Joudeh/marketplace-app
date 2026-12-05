import { ADMIN_SETTINGS_PATH } from "@/config/admin-routes";
import { Link, useSearchParams } from "react-router";
import { motion } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { UserIcon, SecurityCheckIcon, Settings02Icon } from "@hugeicons/core-free-icons";
import { PageHeading } from "@/components/layout/page-heading";
import { AppearancePreferenceControls } from "@/features/settings/components/appearance-preference-controls";
import { ProfileSettings } from "@/features/settings/components/profile-settings";
import { SecuritySettings } from "@/features/settings/components/security-settings";
import { usePreferences } from "@/app/providers/preferences";

const groups = [
	{
		title: "Account",
		items: [
			{ id: "profile", label: "Profile", icon: UserIcon },
			{ id: "security", label: "Security", icon: SecurityCheckIcon },
		],
	},
	{ title: "Preferences", items: [{ id: "appearance", label: "Appearance", icon: Settings02Icon }] },
];

const panels = {
	profile: ProfileSettings,
	security: SecuritySettings,
	appearance: AppearancePreferenceControls,
};

const descriptions = {
	profile: "Manage your administrator name and view your account details.",
	security: "Manage your password and two-factor authentication.",
	appearance: "Adjust theme, accessibility, and layout preferences.",
};

export function SettingsPage() {
	const [params] = useSearchParams();
	const section = params.get("section");
	const active = ["security", "appearance"].includes(section) ? section : "profile";
	const item = groups.flatMap(({ items }) => items).find(({ id }) => id === active);
	const Panel = panels[active];
	const { motionReduced } = usePreferences();

	return (
		<section className="flex flex-col gap-8">
			<PageHeading
				title="Settings"
				description="Manage your profile, account security, and appearance."
			/>
			<div className="grid min-w-0 gap-8 md:grid-cols-[minmax(9rem,13rem)_minmax(0,1fr)]">
				<nav
					aria-label="Settings"
					className="flex flex-wrap gap-x-6 gap-y-4 md:flex-col"
				>
					{groups.map(({ title, items }) => (
						<div
							key={title}
							className="flex flex-col gap-1.5"
						>
							<p className="text-muted-foreground px-3 text-xs font-semibold uppercase">{title}</p>
							{items.map(({ id, label, icon }) => (
								<Link
									key={id}
									to={id === "profile" ? ADMIN_SETTINGS_PATH : ADMIN_SETTINGS_PATH + "?section=" + id}
									aria-current={active === id ? "page" : undefined}
									className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring aria-[current=page]:border-border aria-[current=page]:bg-card aria-[current=page]:text-foreground flex min-h-10 items-center gap-2.5 rounded-md border border-transparent px-3 text-sm font-medium focus-visible:outline-2"
								>
									<HugeiconsIcon
										icon={icon}
										size={17}
										aria-hidden="true"
									/>
									{label}
								</Link>
							))}
						</div>
					))}
				</nav>
				<motion.div
					key={active}
					aria-labelledby="settings-section-title"
					className="flex min-w-0 flex-col gap-5"
					initial={motionReduced ? false : { opacity: 0.75 }}
					animate={{ opacity: 1 }}
					transition={{ duration: 0.15 }}
				>
					<div>
						<h2
							id="settings-section-title"
							className="text-xl font-semibold"
						>
							{item.label}
						</h2>
						<p className="text-muted-foreground text-sm">{descriptions[active]}</p>
					</div>
					<Panel />
				</motion.div>
			</div>
		</section>
	);
}
