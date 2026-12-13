import product from "../../../../assets/images/customer-hero/product.webp";
import portrait from "../../../../assets/images/customer-hero/portrait.webp";
import film from "../../../../assets/images/customer-hero/film.webp";
import podcast from "../../../../assets/images/customer-hero/podcast.webp";
import reels from "../../../../assets/images/customer-hero/reels.webp";
import styles from "./project-workspace.module.css";

const names = ["brief", "ai", "discovery", "bookings", "assets", "delivery"];

export function CreativeArtifacts({ label, focus, onFocus, onBlur, onSelect }) {
	const objects = [
		<div
			className={styles.briefPaper}
			aria-hidden="true"
		>
			<div className={styles.folio}>
				<span>CAPTURE</span>
				<span>01 / 06</span>
			</div>
			<strong>{label("brief")}</strong>
			<div className={styles.briefImage}>
				<img
					src={portrait}
					alt=""
					loading="lazy"
				/>
			</div>
			<div className={styles.editorialRule}>
				<i />
				<i />
				<i />
			</div>
		</div>,
		<div
			className={styles.prism}
			aria-hidden="true"
		>
			<div className={styles.folio}>
				<span>CAPTURE</span>
				<span>02 / 06</span>
			</div>
			<div className={styles.optics}>
				<i />
				<i />
				<i />
				<i />
			</div>
			<strong>{label("ai")}</strong>
		</div>,
		<div
			className={styles.contact}
			aria-hidden="true"
		>
			<div className={styles.folio}>
				<strong>{label("discovery")}</strong>
				<span>03 / 06</span>
			</div>
			<div className={styles.contactFrames}>
				<img
					src={film}
					alt=""
					loading="lazy"
				/>
				<img
					src={podcast}
					alt=""
					loading="lazy"
				/>
				<img
					src={reels}
					alt=""
					loading="lazy"
				/>
			</div>
		</div>,
		<div
			className={styles.ticket}
			aria-hidden="true"
		>
			<div className={styles.folio}>
				<span>CAPTURE</span>
				<span>04 / 06</span>
			</div>
			<strong>{label("bookings")}</strong>
			<div className={styles.ticketStamp}>
				<time>14:30</time>
				<i />
			</div>
		</div>,
		<div
			className={styles.folder}
			aria-hidden="true"
		>
			<div className={styles.folio}>
				<span>CAPTURE</span>
				<span>05 / 06</span>
			</div>
			<div className={styles.folderPrints}>
				<img
					src={film}
					alt=""
					loading="lazy"
				/>
				<img
					src={reels}
					alt=""
					loading="lazy"
				/>
			</div>
			<strong>{label("assets")}</strong>
		</div>,
		<div
			className={styles.delivery}
			aria-hidden="true"
		>
			<img
				src={product}
				alt=""
				loading="lazy"
			/>
			<div className={styles.folio}>
				<strong>{label("delivery")}</strong>
				<span>06 / 06</span>
			</div>
		</div>,
	];

	return names.map((name, index) => (
		<div
			className={styles.piece}
			data-artifact={name}
			key={name}
		>
			<button
				className={styles.artifact}
				type="button"
				aria-label={label(name)}
				aria-pressed={focus === index}
				data-focused={focus === index}
				onPointerEnter={(event) => {
					if (event.pointerType === "mouse") onFocus(index);
				}}
				onPointerLeave={(event) => {
					if (event.pointerType === "mouse" && !event.currentTarget.matches(":focus-visible")) onBlur(index);
				}}
				onFocus={(event) => {
					if (event.currentTarget.matches(":focus-visible")) onFocus(index);
				}}
				onBlur={() => onBlur(index)}
				onClick={(event) => {
					if (event.detail && !matchMedia("(hover: hover) and (pointer: fine)").matches) onSelect(index);
				}}
			>
				{objects[index]}
				<span className={styles.artifactLabel}>{label(name)}</span>
			</button>
		</div>
	));
}
