import { useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerButton } from "../../components/customer/customer-button.jsx";
import styles from "./account.module.css";

const pages = {
	"/terms": ["terms", "demoNotice", "demoUse", "testHelp", "demoContent"],
	"/privacy": ["privacy", "demoNotice", "demoData", "demoSharing", "demoChoices"],
	"/about": ["about", "aboutText"],
	"/how-it-works": ["howItWorks", "choose", "payHelp", "testHelp", "statusHelp"],
	"/help": ["help", "accountHelp", "statusHelp", "testHelp"],
};
export function Component() {
	const { pathname } = useLocation();
	const { t } = useTranslation();
	const [title, ...lines] = pages[pathname.toLowerCase().replace(/\/+$/, "")];
	return (
		<section className={styles.shell}>
			<h1>{t("customerFooter." + title)}</h1>
			<div className={styles.list}>
				{lines.map((key) => (
					<p key={key}>{t("customerRoute." + key)}</p>
				))}
			</div>
			<div className={styles.actions}>
				<CustomerButton
					variant="primary"
					to="/explore"
				>
					{t("customerRoute.back")}
				</CustomerButton>
				<CustomerButton to="/account">{t("customerRoute.account")}</CustomerButton>
			</div>
		</section>
	);
}
