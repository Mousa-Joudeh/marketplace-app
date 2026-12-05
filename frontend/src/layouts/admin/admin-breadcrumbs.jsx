import { ADMIN_HOME_PATH } from "@/config/admin-routes";
import { Link, useMatches } from "react-router";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export function AdminBreadcrumbs() {
	const page = useMatches().findLast(({ handle }) => handle?.breadcrumb)?.handle.breadcrumb;

	return (
		<Breadcrumb
			aria-label="Breadcrumb"
			className="hidden min-w-0 md:block"
		>
			<BreadcrumbList className="min-w-0 flex-nowrap">
				<BreadcrumbItem className="shrink-0">
					<BreadcrumbLink render={<Link to={ADMIN_HOME_PATH} />}>Marketplace</BreadcrumbLink>
				</BreadcrumbItem>
				<BreadcrumbSeparator>/</BreadcrumbSeparator>
				<BreadcrumbItem className="min-w-0">
					<BreadcrumbPage className="text-primary truncate font-semibold">{page}</BreadcrumbPage>
				</BreadcrumbItem>
			</BreadcrumbList>
		</Breadcrumb>
	);
}
