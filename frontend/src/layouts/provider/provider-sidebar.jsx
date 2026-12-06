import { Link } from "react-router";
import {
	Activity01Icon,
	AiMagicIcon,
	Analytics01Icon,
	Briefcase01Icon,
	Calendar03Icon,
	CalendarCheckIn01Icon,
	Camera01Icon,
	CreditCardIcon,
	DashboardSquare02Icon,
	Image01Icon,
	LockPasswordIcon,
	PackageIcon,
	StarIcon,
	Video01Icon,
	Wrench01Icon,
} from "@hugeicons/core-free-icons";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ShellBrand, ShellMobileNavigation, ShellSidebar } from "@/layouts/shared/shell-chrome";

const providerNavigation = [
	[
		"Workspace",
		[
			{
				id: "overview",
				label: "Overview",
				path: "/provider/overview",
				icon: DashboardSquare02Icon,
				available: true,
			},
			{ id: "bookings", label: "Bookings", path: "/provider/bookings", icon: Calendar03Icon, available: true },
			{
				id: "availability",
				label: "Availability",
				path: "/provider/availability",
				icon: CalendarCheckIn01Icon,
				available: true,
			},
		],
	],
	[
		"Catalog",
		[
			{ id: "spaces", label: "Spaces", path: "/provider/catalog/spaces", icon: Camera01Icon, available: true },
			{
				id: "services",
				label: "Services",
				path: "/provider/catalog/services",
				icon: Video01Icon,
				available: true,
			},
			{
				id: "packages",
				label: "Packages",
				path: "/provider/catalog/packages",
				icon: PackageIcon,
				available: true,
			},
			{
				id: "equipment",
				label: "Equipment",
				path: "/provider/catalog/equipment",
				icon: Wrench01Icon,
				available: true,
			},
		],
	],
	[
		"Business",
		[
			{
				id: "analytics",
				label: "Analytics",
				path: "/provider/analytics",
				icon: Analytics01Icon,
				available: true,
			},
			{ id: "finance", label: "Finance", path: "/provider/finance", icon: CreditCardIcon, available: true },
			{ id: "reviews", label: "Reviews", path: "/provider/reviews", icon: StarIcon, available: true },
		],
	],
	["Intelligence", [{ id: "ai", label: "AI Assistant", path: "/provider/ai", icon: AiMagicIcon, available: true }]],
	[
		"Account",
		[
			{
				id: "profile",
				label: "Business Profile",
				path: "/provider/profile",
				icon: Briefcase01Icon,
				available: true,
			},
			{ id: "portfolio", label: "Portfolio", path: "/provider/portfolio", icon: Image01Icon, available: true },
			{ id: "activity", label: "Activity", path: "/provider/activity", icon: Activity01Icon, available: true },
			{
				id: "security",
				label: "Account Security",
				path: "/provider/account/security",
				icon: LockPasswordIcon,
				available: true,
			},
		],
	],
];

export function providerDestination(id) {
	return providerDestinations.find((item) => item.id === id)?.path;
}

const navigation = {
	groups: providerNavigation.flatMap(([group, items]) => {
		const available = items.filter((item) => item.available);
		return available.length ? [[group, available]] : [];
	}),
	home: "/provider/overview",
	label: "Provider navigation",
};

export const providerDestinations = navigation.groups.flatMap(([, items]) => items);

function ProviderBrand({ iconsOnly, onNavigate }) {
	return (
		<ShellBrand
			home={navigation.home}
			name="Capture Provider"
			initials="C"
			iconsOnly={iconsOnly}
			onNavigate={onNavigate}
		/>
	);
}

function BusinessIdentity({ businessName, approvalStatus, iconsOnly = false, onNavigate }) {
	const name = businessName?.trim();
	const initials = name
		?.split(/\s+/)
		.slice(0, 2)
		.map((part) => Array.from(part)[0])
		.join("")
		.toLocaleUpperCase();
	const approved = approvalStatus === "approved";
	const label = [name || "Business Profile", approved ? "Approved" : null].filter(Boolean).join(", ");
	const link = (
		<Link
			to="/provider/profile"
			onClick={onNavigate}
			aria-label={label}
			className={
				"hover:bg-sidebar-accent focus-visible:ring-sidebar-ring flex min-w-0 items-center gap-2 rounded-md p-1 outline-none focus-visible:ring-2 " +
				(iconsOnly ? "justify-center" : "px-2")
			}
		>
			<Avatar>
				<AvatarFallback>{initials || "–"}</AvatarFallback>
				{iconsOnly && approved && (
					<span
						aria-hidden="true"
						className="ring-sidebar absolute end-0 bottom-0 size-2 rounded-full bg-emerald-600 ring-2"
					/>
				)}
			</Avatar>
			{!iconsOnly && (
				<div className="min-w-0">
					<p className="truncate text-sm font-semibold">{name || "Business Profile"}</p>
					{approved && (
						<p className="text-muted-foreground flex items-center gap-1.5 text-xs">
							<span
								className="size-1.5 rounded-full bg-emerald-600"
								aria-hidden="true"
							/>
							Approved
						</p>
					)}
				</div>
			)}
		</Link>
	);
	return (
		<div className={iconsOnly ? "px-2 pt-3" : "px-4 pt-3"}>
			{iconsOnly ? (
				<Tooltip>
					<TooltipTrigger
						nativeButton={false}
						render={link}
					/>
					<TooltipContent side="right">{label}</TooltipContent>
				</Tooltip>
			) : (
				link
			)}
		</div>
	);
}

export function ProviderSidebar({ mode, control, businessName, approvalStatus }) {
	return (
		<ShellSidebar
			mode={mode}
			control={control}
			Brand={ProviderBrand}
			widthClass="w-(--provider-sidebar-width)"
			navigation={navigation}
			identity={
				<BusinessIdentity
					businessName={businessName}
					approvalStatus={approvalStatus}
					iconsOnly={mode === "icons"}
				/>
			}
		/>
	);
}

export function ProviderMobileNavigation({ businessName, approvalStatus }) {
	return (
		<ShellMobileNavigation
			navigation={navigation}
			renderBrand={(close) => <ProviderBrand onNavigate={close} />}
			renderIdentity={(close) => (
				<BusinessIdentity
					businessName={businessName}
					approvalStatus={approvalStatus}
					onNavigate={close}
				/>
			)}
		/>
	);
}
