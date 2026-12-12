import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import { craftSearchEntry, serviceCrafts } from "./service-craft-data.js";
import styles from "./customer-services.module.css";

export function CustomerServices() {
	const { t } = useTranslation();
	const { openSearch } = useCustomerSearch();
	const [selection, setSelection] = useState({ active: 0, changed: false });
	const id = useId();
	const activeCraft = serviceCrafts[selection.active];

	function select(index) {
		setSelection((current) => (current.active === index ? current : { active: index, changed: true }));
	}

	return (
		<section
			id="services"
			className={styles.section}
			aria-labelledby={id + "-title"}
		>
			<header className={styles.head}>
				<h2 id={id + "-title"}>{t("customerServices.title")}</h2>
				<button
					type="button"
					className={styles.explore}
					data-customer-search-trigger
					aria-haspopup="dialog"
					onClick={(event) =>
						openSearch(event, craftSearchEntry(t("customerServices.crafts." + activeCraft.id + ".query")))
					}
				>
					{t("customerServices.explore")}
					<span className={styles.actionEnd}>
						<svg
							aria-hidden="true"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.7"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M4 12h15m-6-6 6 6-6 6" />
						</svg>
					</span>
				</button>
			</header>
			<div className={styles.body}>
				<ul
					className={styles.list}
					aria-label={t("customerServices.craftTypes")}
				>
					{serviceCrafts.map((craft, index) => {
						const current = index === selection.active;
						const prefix = "customerServices.crafts." + craft.id;
						const description = id + "-" + craft.id;
						return (
							<li key={craft.id}>
								<button
									type="button"
									aria-pressed={current}
									aria-label={t(prefix + ".label")}
									aria-describedby={current ? description : undefined}
									onPointerEnter={(event) => {
										if (event.pointerType !== "touch") select(index);
									}}
									onFocus={() => select(index)}
									onClick={() => select(index)}
								>
									<strong>{t(prefix + ".label")}</strong>
									<small
										id={description}
										aria-hidden={!current}
									>
										{t(prefix + ".description")}
									</small>
								</button>
							</li>
						);
					})}
				</ul>
				<div
					className={styles.monitor}
					aria-hidden="true"
				>
					<div
						className={styles.framing}
						style={{
							transform: `scale(${activeCraft.scale})`,
							transformOrigin: activeCraft.focalPoint,
						}}
					>
						{serviceCrafts.map((craft, index) => (
							<img
								key={craft.id}
								src={craft.image}
								width="1200"
								height="1500"
								loading="lazy"
								alt=""
								draggable="false"
								data-active={index === selection.active}
								data-cut={selection.changed && index === selection.active}
								style={{ objectPosition: craft.focalPoint }}
							/>
						))}
					</div>
					<span className={styles.corners} />
				</div>
			</div>
		</section>
	);
}
