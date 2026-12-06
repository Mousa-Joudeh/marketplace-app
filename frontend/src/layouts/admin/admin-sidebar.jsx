import { ADMIN_HOME_PATH } from "@/config/admin-routes";
import { brand } from "@/config/brand";
import { adminPages, adminSidebarGroups } from "@/config/admin-navigation";
import { ShellBrand, ShellMobileNavigation, ShellSidebar } from "@/layouts/shared/shell-chrome";

const navigation = {
	groups: adminSidebarGroups.map(([group, items]) => [group, items.map((key) => adminPages[key])]),
	home: ADMIN_HOME_PATH,
	label: "Main navigation",
	linkClass: "group ",
};

export function AdminBrand({ iconsOnly }) {
	return (
		<ShellBrand
			home={navigation.home}
			name={brand.name}
			initials={brand.initials}
			iconsOnly={iconsOnly}
		/>
	);
}

export function AdminSidebar({ mode, control }) {
	return (
		<ShellSidebar
			mode={mode}
			control={control}
			Brand={AdminBrand}
			widthClass="w-(--admin-sidebar-width)"
			navigation={navigation}
		/>
	);
}

export function MobileNavigation() {
	return <ShellMobileNavigation navigation={navigation} />;
}
