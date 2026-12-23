import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { CustomerButton as Button } from "../../components/customer/customer-button.jsx";
import { request } from "../../services/api/client.js";
import styles from "./account.module.css";

const root = "/api/customer/projects";
function useData(path) {
	return useQuery({
		queryKey: ["workspace", path],
		queryFn: ({ signal }) => request(path, { signal }),
		retry: false,
		gcTime: 0,
		refetchOnWindowFocus: false,
	});
}
function Pages({ url, t, children }) {
	const [page, setPage] = useState(1);
	const { isPending, isError, data } = useData(url + (url.includes("?") ? "&" : "?") + "page=" + page);
	if (isPending) return <p>{t("loading")}</p>;
	if (isError) return <p role="alert">{t("failure")}</p>;
	return (
		<div className={styles.list}>
			{data.data.length ? data.data.map(children) : <p>{t("empty")}</p>}
			<div className={styles.actions}>
				{page > 1 && <Button onClick={() => setPage(page - 1)}>{t("previous")}</Button>}
				{page < (data.meta ?? data).last_page && <Button onClick={() => setPage(page + 1)}>{t("next")}</Button>}
			</div>
		</div>
	);
}
function Brief({ row, t, write, busy }) {
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				const values = Object.fromEntries(new FormData(e.currentTarget));
				if (values.status === "archived" && !window.confirm(t("confirm"))) return;
				write("", row ? "PATCH" : "POST", { ...values, budget: values.budget || null });
			}}
		>
			<label>
				{t("title")}
				<input
					required
					maxLength={255}
					name="title"
					defaultValue={row?.title}
				/>
			</label>
			<label>
				{t("brief")}
				<textarea
					required
					name="brief"
					maxLength={10000}
					defaultValue={row?.brief}
				/>
			</label>
			<label>
				{t("budget")}
				<input
					type="number"
					step="0.001"
					min="0"
					max="999999999.999"
					name="budget"
					defaultValue={row?.budget}
				/>
			</label>
			{row && (
				<label>
					{t("state")}
					<select
						name="status"
						defaultValue={row.status}
					>
						{["draft", "in_progress", "completed", "archived"].map((s) => (
							<option
								key={s}
								value={s}
							>
								{t(s)}
							</option>
						))}
					</select>
				</label>
			)}
			<Button
				type="submit"
				variant="primary"
				loading={busy}
			>
				{t(row ? "save" : "newProject")}
			</Button>
		</form>
	);
}
function Plan({ row, t, write, busy }) {
	const [plan, setPlan] = useState(() => ({
		revision: row.planning_revision,
		requirements: row.planning?.requirements ?? [],
		milestones: row.planning?.milestones ?? [],
	}));
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				write("/planning", "PATCH", plan);
			}}
		>
			{["requirements", "milestones"].map((kind) => {
				const tasks = plan[kind],
					check = kind === "requirements",
					field = check ? "text" : "title";
				const change = (items) => setPlan({ ...plan, [kind]: items });
				return (
					<section
						key={kind}
						className={styles.list}
					>
						<h2>{t(kind)}</h2>
						{tasks.map((task) => {
							const update = (fields) =>
								change(tasks.map((item) => (item.id === task.id ? { ...item, ...fields } : item)));
							return (
								<div
									key={task.id}
									className={styles.actions}
								>
									<input
										required
										maxLength={255}
										aria-label={t("title")}
										value={task[field]}
										onChange={(e) => update({ [field]: e.target.value })}
									/>
									{check ? (
										<label>
											{t("done")}
											<input
												type="checkbox"
												checked={task.done}
												onChange={(e) => update({ done: e.target.checked })}
											/>
										</label>
									) : (
										<input
											type="date"
											required
											aria-label={t("date")}
											value={task.due_date}
											onChange={(e) => update({ due_date: e.target.value })}
										/>
									)}
									<Button onClick={() => change(tasks.filter((item) => item.id !== task.id))}>
										{t("remove")}
									</Button>
								</div>
							);
						})}
						<Button
							disabled={tasks.length >= (check ? 50 : 30)}
							onClick={() =>
								change([
									...tasks,
									{
										id: crypto.randomUUID(),
										...(check ? { text: "", done: false } : { title: "", due_date: "" }),
									},
								])
							}
						>
							{t("add")}
						</Button>
					</section>
				);
			})}
			<Button
				type="submit"
				loading={busy}
			>
				{t("save")}
			</Button>
		</form>
	);
}
function Files({ path, t, write, busy, locked }) {
	return (
		<section className={styles.list}>
			<h2>{t("assets")}</h2>
			{!locked && (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						write("/assets", "POST", new FormData(e.currentTarget));
					}}
				>
					<label>
						{t("file")}
						<input
							type="file"
							name="file"
							required
							accept=".jpg,.jpeg,.pdf,.png"
						/>
					</label>
					<Button
						type="submit"
						loading={busy}
					>
						{t("upload")}
					</Button>
				</form>
			)}
			<Pages
				url={path + "/assets"}
				t={t}
			>
				{(file) => {
					const asset = "/assets/" + file.id;
					return (
						<article key={file.id}>
							<strong>{file.display_name || file.original_name}</strong>
							{file.download_path && (
								<Button
									href={path + asset + "/file"}
									download
								>
									{t("download")}
								</Button>
							)}
							{!locked &&
								(file.shared_booking_id ? (
									<Button
										disabled={busy}
										onClick={() => write(asset + "/share/" + file.shared_booking_id, "DELETE")}
									>
										{t("unshare") + " #" + file.shared_booking_id}
									</Button>
								) : (
									<>
										<form
											onSubmit={(e) => {
												e.preventDefault();
												if (window.confirm(t("confirm")))
													write(
														asset + "/share/" + e.currentTarget.elements.booking.value,
														"PUT",
													);
											}}
										>
											<label>
												{t("share")} #
												<input
													required
													name="booking"
													pattern="[1-9][0-9]{0,18}"
													inputMode="numeric"
												/>
											</label>
											<Button
												type="submit"
												disabled={busy}
											>
												{t("share")}
											</Button>
										</form>
										<Button
											disabled={busy}
											onClick={() => {
												if (window.confirm(t("confirm"))) write(asset, "DELETE");
											}}
										>
											{t("remove")}
										</Button>
									</>
								))}
						</article>
					);
				}}
			</Pages>
		</section>
	);
}
function Workspace({ id, t }) {
	const navigate = useNavigate();
	const path = id ? root + "/" + id : root;
	const [busy, setBusy] = useState(false),
		[failed, setFailed] = useState(false),
		[version, setVersion] = useState(0);
	const query = useQuery({
		queryKey: ["project", id],
		queryFn: ({ signal }) => request(path, { signal }),
		enabled: !!id,
		retry: false,
		gcTime: 0,
		refetchOnWindowFocus: false,
	});
	const row = query.data?.data,
		locked = row?.status === "archived";
	async function write(suffix, method, body) {
		if (busy) return;
		setBusy(true);
		setFailed(false);
		try {
			await request("/sanctum/csrf-cookie");
			const result = await request(path + suffix, { method, body });
			if (!id || suffix === "/duplicate") navigate("/account/projects/" + result.data.id);
			else if (!suffix && method === "DELETE") navigate("/account/projects");
			else {
				await query.refetch();
				setVersion((v) => v + 1);
			}
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}
	if (id && query.isPending) return <p>{t("loading")}</p>;
	if (id && query.isError) return <p role="alert">{t("failure")}</p>;
	const props = { t, write, busy, row };
	return (
		<div className={styles.list}>
			{failed && <p role="alert">{t("failure")}</p>}
			{!id ? (
				<>
					<details>
						<summary>{t("newProject")}</summary>
						<Brief {...props} />
					</details>
					<Pages
						url={root}
						t={t}
					>
						{(item) => (
							<article key={item.id}>
								<h2>{item.title}</h2>
								<p>{t(item.status)}</p>
								<Button to={"/account/projects/" + item.id}>{t("submit")}</Button>
							</article>
						)}
					</Pages>
				</>
			) : (
				<>
					{locked ? (
						<>
							<h2>{row.title}</h2>
							<p>{row.brief}</p>
						</>
					) : (
						<>
							<Brief {...props} />
							<Plan
								key={row.planning_revision}
								{...props}
							/>
						</>
					)}
					<div className={styles.actions}>
						<Button
							disabled={busy}
							onClick={() => write("/duplicate", "POST", {})}
						>
							{t("duplicate")}
						</Button>
						{row.status === "draft" && (
							<Button
								disabled={busy}
								onClick={() => {
									if (window.confirm(t("confirm"))) write("", "DELETE");
								}}
							>
								{t("remove")}
							</Button>
						)}
					</div>
					<h2>{t("bookings")}</h2>
					{!locked && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								write("/bookings/" + e.currentTarget.elements.booking.value, "PUT");
							}}
						>
							<label>
								{t("link")} #
								<input
									name="booking"
									required
									pattern="[1-9][0-9]{0,18}"
									inputMode="numeric"
								/>
							</label>
							<Button
								type="submit"
								disabled={busy}
							>
								{t("link")}
							</Button>
						</form>
					)}
					<Pages
						key={"links" + version}
						url={"/api/customer/bookings?project_id=" + id}
						t={t}
					>
						{(item) => (
							<article key={item.id}>
								<Button to={"/account/bookings/" + item.id}>{"#" + item.id}</Button>
								{!locked && (
									<Button
										disabled={busy}
										onClick={() => write("/bookings/" + item.id, "DELETE")}
									>
										{t("unlink")}
									</Button>
								)}
							</article>
						)}
					</Pages>
					<Files
						key={version}
						{...props}
						path={path}
						locked={locked}
					/>
				</>
			)}
		</div>
	);
}
export function Component() {
	const { project } = useParams();
	const { t } = useTranslation(undefined, { keyPrefix: "customerRoute" });
	return (
		<section className={styles.shell}>
			<Button to={project ? "/account/projects" : "/account"}>{t(project ? "projects" : "account")}</Button>
			<h1>{t("projects")}</h1>
			{!project || /^[1-9]\d*$/.test(project) ? (
				<Workspace
					key={project}
					id={project}
					t={t}
				/>
			) : (
				<p role="alert">{t("failure")}</p>
			)}
		</section>
	);
}
