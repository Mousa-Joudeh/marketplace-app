import { useLocation } from "react-router";
import { catalogKindForPath } from "../../config/customer-catalog.js";
import { CatalogPage } from "../../features/customer/catalog/catalog-page.jsx";

export function Component() {
	const { pathname } = useLocation();
	const kind = catalogKindForPath(pathname);
	return kind ? (
		<CatalogPage
			key={kind}
			kind={kind}
		/>
	) : null;
}
