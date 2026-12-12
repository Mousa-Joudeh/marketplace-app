import { CreativeGoals } from "../../features/customer/home/creative-goals/creative-goals.jsx";
import { CustomerHero } from "../../features/customer/home/hero/customer-hero.jsx";

import { OneFrame } from "../../features/customer/home/one-frame/one-frame.jsx";

export function Component() {
	return (
		<>
			<CustomerHero />
			<CreativeGoals />
			<OneFrame />
		</>
	);
}
