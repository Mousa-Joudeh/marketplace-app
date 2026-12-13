import { ProjectWorkspace } from "../../features/customer/home/project-workspace/project-workspace.jsx";
import { ReviewsDiscovery } from "../../features/customer/home/reviews/reviews-discovery.jsx";
import { CompaniesDiscovery } from "../../features/customer/home/companies/companies-discovery.jsx";
import { CreativesDiscovery } from "../../features/customer/home/creatives/creatives-discovery.jsx";
import { PackagesDiscovery } from "../../features/customer/home/packages/packages-discovery.jsx";
import { ProductionPackages } from "../../features/customer/home/production-packages/production-packages.jsx";
import { ServicesDiscovery } from "../../features/customer/home/services/services-discovery.jsx";
import { CustomerServices } from "../../features/customer/home/services/customer-services.jsx";
import { CreativeGoals } from "../../features/customer/home/creative-goals/creative-goals.jsx";
import { CustomerHero } from "../../features/customer/home/hero/customer-hero.jsx";

import { OneFrame } from "../../features/customer/home/one-frame/one-frame.jsx";

import { CustomerSpaces } from "../../features/customer/home/spaces/customer-spaces.jsx";

import { SpacesDiscovery } from "../../features/customer/home/spaces/spaces-discovery.jsx";

export function Component() {
	return (
		<>
			<CustomerHero />
			<CreativeGoals />
			<OneFrame />
			<CustomerSpaces />
			<SpacesDiscovery />
			<CustomerServices />
			<ServicesDiscovery />
			<ProductionPackages />
			<PackagesDiscovery />
			<CreativesDiscovery />
			<CompaniesDiscovery />
			<ReviewsDiscovery />
			<ProjectWorkspace />
		</>
	);
}
