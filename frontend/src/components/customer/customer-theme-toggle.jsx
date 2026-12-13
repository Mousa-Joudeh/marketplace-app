import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";

export function CustomerThemeToggle({ theme, onToggle, className }) {
	const { t } = useTranslation();
	const dark = theme === "dark";
	const Icon = dark ? Sun : Moon;
	const label = t("customerCatalog.theme." + (dark ? "light" : "dark"));
	return (
		<button
			type="button"
			className={className}
			aria-label={label}
			title={label}
			onClick={onToggle}
		>
			<Icon
				size={19}
				strokeWidth={1.7}
				aria-hidden="true"
			/>
		</button>
	);
}
