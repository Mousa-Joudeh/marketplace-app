import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, ScanLine, X } from "lucide-react";
import styles from "./listing-details.module.css";

export function ListingGallery({ item, t, language }) {
	const [index, setIndex] = useState(0);
	const [failed, setFailed] = useState([]);
	const dialog = useRef(null);
	const images = item.images.filter((image) => !failed.includes(image.url));
	const current = images[index] ?? images[0];
	const position = images.indexOf(current);
	const rtl = language === "ar";
	const move = (step) => setIndex((position + step + images.length) % images.length);
	const controls = images.length > 1 && (
		<div className={styles.controls}>
			<button
				type="button"
				aria-label={t("customerCatalog.previous")}
				onClick={() => move(-1)}
			>
				{rtl ? <ChevronRight /> : <ChevronLeft />}
			</button>
			<span
				dir="ltr"
				aria-live="polite"
			>
				{position + 1} / {images.length}
			</span>
			<button
				type="button"
				aria-label={t("customerCatalog.next")}
				onClick={() => move(1)}
			>
				{rtl ? <ChevronLeft /> : <ChevronRight />}
			</button>
		</div>
	);
	return (
		<div className={styles.gallery}>
			{!current ? (
				<div className={styles.empty}>
					<ScanLine
						size={72}
						strokeWidth={1}
					/>
					{t("listing.noImage")}
				</div>
			) : (
				<>
					<div
						className={styles.frame}
						onPointerMove={(event) => {
							if (event.pointerType !== "mouse") return;
							const box = event.currentTarget.getBoundingClientRect();
							event.currentTarget.style.setProperty(
								"--depth",
								((event.clientY - box.top) / box.height - 0.5) * -12 + "px",
							);
						}}
						onPointerLeave={(event) => event.currentTarget.style.removeProperty("--depth")}
					>
						{images.map((image, i) => (
							<img
								key={image.url}
								src={image.url}
								alt={image.alt_text || item.title}
								aria-hidden={position !== i}
								loading={i === 0 ? "eager" : "lazy"}
								onError={() => setFailed((prev) => [...prev, image.url])}
							/>
						))}
						<button
							type="button"
							className={styles.expand}
							aria-label={t("listing.expand")}
							onClick={() => dialog.current.showModal()}
						>
							<Maximize2 size={20} />
						</button>
						{controls}
					</div>
					{images.length > 1 && (
						<div className={styles.thumbs}>
							{images.map((image, i) => (
								<button
									key={image.url}
									type="button"
									aria-pressed={i === position}
									onClick={() => setIndex(i)}
								>
									<img
										src={image.url}
										alt={t("listing.photo", { value: i + 1 })}
									/>
								</button>
							))}
						</div>
					)}
					<dialog
						ref={dialog}
						className={styles.dialog}
						aria-label={item.title}
						onKeyDown={(event) => {
							if (event.key === "ArrowRight") move(rtl ? -1 : 1);
							if (event.key === "ArrowLeft") move(rtl ? 1 : -1);
						}}
					>
						<img
							src={current.url}
							alt={current.alt_text || item.title}
						/>
						<button
							type="button"
							className={styles.expand}
							aria-label={t("customerCatalog.close")}
							onClick={() => dialog.current.close()}
						>
							<X />
						</button>

						{controls}
					</dialog>
				</>
			)}
		</div>
	);
}
