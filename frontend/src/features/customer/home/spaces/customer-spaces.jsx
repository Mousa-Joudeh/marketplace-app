import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import { spaceRooms, spaceSearchEntry } from "./space-room-data.js";
import styles from "./customer-spaces.module.css";

export function CustomerSpaces() {
	const { t } = useTranslation();
	const { openSearch } = useCustomerSearch();
	const [active, setActive] = useState(0);
	const id = useId();

	return (
		<section
			id="spaces"
			className={styles.section}
			aria-labelledby={id + "-title"}
		>
			<header className={styles.head}>
				<h2 id={id + "-title"}>
					{t("customerSpaces.titleStart")}
					<br />
					{t("customerSpaces.titleEnd")}
				</h2>
				<div>
					<p>{t("customerSpaces.intro")}</p>
					<button
						className={styles.explore}
						type="button"
						aria-haspopup="dialog"
						data-customer-search-trigger
						onClick={(event) => {
							// Replace this search handoff with the dedicated Spaces page when that route is approved.
							openSearch(
								event,
								spaceSearchEntry(t("customerSpaces.rooms." + spaceRooms[active].id + ".query")),
							);
						}}
					>
						{t("customerSpaces.explore")}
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
				</div>
			</header>
			<div
				className={styles.rooms}
				role="group"
				aria-label={t("customerSpaces.roomTypes")}
			>
				{spaceRooms.map((room, index) => {
					const current = active === index;
					const prefix = "customerSpaces.rooms." + room.id;
					const description = id + "-" + room.id;
					return (
						<button
							key={room.id}
							type="button"
							className={styles.room}
							aria-label={t(prefix + ".label")}
							aria-expanded={current}
							aria-controls={description}
							aria-describedby={current ? description : undefined}
							onClick={() => setActive(index)}
							onPointerEnter={(event) => {
								if (event.pointerType !== "touch" && window.matchMedia("(width > 820px)").matches)
									setActive(index);
							}}
						>
							<img
								src={room.image}
								alt=""
								loading="lazy"
								draggable="false"
							/>
							<span
								className={styles.corners}
								aria-hidden="true"
							/>
							<span className={styles.caption}>
								<strong>{t(prefix + ".label")}</strong>
								<span
									className={styles.description}
									id={description}
									hidden={!current}
								>
									{t(prefix + ".description")}
								</span>
							</span>
						</button>
					);
				})}
			</div>
		</section>
	);
}
