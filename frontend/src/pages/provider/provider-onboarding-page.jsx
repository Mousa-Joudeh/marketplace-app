import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { IdentityField, IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { ProviderAccessGate } from "@/features/provider/identity/components/provider-access-gate.jsx";
import {
	evidenceLabels,
	ProviderEvidenceForm,
} from "@/features/provider/identity/components/provider-evidence-form.jsx";
import { useProviderAuthNavigation } from "@/features/provider/identity/hooks/use-provider-session.js";

const statusLabels = { draft: "Draft", pending: "Pending review", approved: "Approved", rejected: "Rejected" };
const fieldLabels = {
	provider_type: "Provider type",
	legal_name: "Legal name",
	business_legal_name: "Registered business name",
	business_registration_number: "Registration number",
	business_authority_basis: "Business authority",
};

function ApplicationFields({ data, run }) {
	const [type, setType] = useState(data.provider_type ?? "individual");
	return (
		<IdentityForm
			label="Save application details"
			onSubmit={(values) => {
				const payload = Object.fromEntries(
					Object.entries(values).map(([name, value]) => [name, value || null]),
				);
				return run(() => providerIdentity.update(payload));
			}}
		>
			<IdentityField
				name="provider_type"
				label={fieldLabels.provider_type}
				value={type}
				onChange={(event) => setType(event.target.value)}
				options={[
					["individual", "Individual"],
					["business", "Business"],
				]}
			/>
			<IdentityField
				name="legal_name"
				label={fieldLabels.legal_name}
				defaultValue={data.legal_name ?? ""}
				maxLength={255}
			/>
			{type === "business" && (
				<>
					<IdentityField
						name="business_legal_name"
						label={fieldLabels.business_legal_name}
						defaultValue={data.business_legal_name ?? ""}
						maxLength={255}
					/>
					<IdentityField
						name="business_registration_number"
						label={fieldLabels.business_registration_number}
						defaultValue={data.business_registration_number ?? ""}
						maxLength={100}
					/>
					<IdentityField
						name="business_authority_basis"
						label={fieldLabels.business_authority_basis}
						defaultValue={data.business_authority_basis ?? ""}
						options={[
							["", "Select authority basis"],
							["named_in_registration", "Named in registration"],
							["separate_authorization", "Separate authorization"],
						]}
					/>
				</>
			)}
		</IdentityForm>
	);
}

function Application({ userId }) {
	const { signOut } = useProviderAuthNavigation();
	const { state } = useLocation();
	const [notice, setNotice] = useState("");
	const busy = useRef(false);
	const application = useQuery({
		queryKey: ["provider", "application", userId],
		queryFn: ({ signal }) => providerIdentity.application(signal),
		gcTime: 0,
		retry: false,
	});
	const data = application.data?.data;
	if (application.error?.status === 401)
		return (
			<Navigate
				replace
				to="/provider/sign-in"
			/>
		);

	async function run(action, success) {
		if (busy.current) throw new Error("Another application update is in progress.");
		busy.current = true;
		setNotice("");
		try {
			await action();
			await application.refetch({ throwOnError: true });
			if (success) setNotice(success);
		} catch (error) {
			if (error.status === 409) await application.refetch();
			throw error;
		} finally {
			busy.current = false;
		}
	}

	const actions = new Set(data?.allowed_actions);
	return (
		<IdentityPanel title="Provider application">
			{state?.workspaceDenied && (
				<p
					role="alert"
					className="text-muted-foreground text-sm"
				>
					The Provider workspace denied access. Review your application and email status.
				</p>
			)}
			{application.isPending && <p role="status">Loading application…</p>}
			{application.isError && (
				<>
					<p role="alert">Your Provider application could not be loaded.</p>
					<IdentityForm
						label="Try again"
						onSubmit={() => application.refetch({ throwOnError: true })}
					/>
				</>
			)}
			{data && !application.isError && (
				<>
					<div className="flex flex-wrap items-center gap-2">
						<Badge variant="secondary">{statusLabels[data.approval_status] ?? "Unavailable"}</Badge>
						<Badge variant="outline">{data.email_verified ? "Email verified" : "Email unverified"}</Badge>
					</div>
					{data.approval_status === "pending" && (
						<p>
							Your application is under review. The submitted details and documents are locked during
							review.
						</p>
					)}
					{data.approval_status === "approved" && (
						<p>
							{data.email_verified
								? "Your Provider application is approved."
								: "Verify your email to complete account setup."}
						</p>
					)}
					{data.approval_status === "approved" && data.email_verified && (
						<Link
							to="/provider/overview"
							className={buttonVariants()}
						>
							Open Overview
						</Link>
					)}
					{data.approval_status === "rejected" && (
						<p>
							{data.rejection_reason ?? "Your application was rejected."}{" "}
							{actions.has("edit") && "Update the application to submit it again."}
						</p>
					)}
					{actions.has("resend_verification") && (
						<IdentityForm
							label="Send verification email"
							onSubmit={() =>
								run(
									providerIdentity.resend,
									"Verification email requested. Check your inbox for the confirmation link.",
								)
							}
						/>
					)}
					{actions.has("edit") && (
						<>
							{data.missing_fields.length > 0 && (
								<p className="text-muted-foreground text-sm">
									Required details:{" "}
									{data.missing_fields.map((field) => fieldLabels[field] ?? field).join(", ")}
								</p>
							)}
							<ApplicationFields
								key={[
									data.provider_type,
									data.legal_name,
									data.business_legal_name,
									data.business_registration_number,
									data.business_authority_basis,
								].join("|")}
								data={data}
								run={run}
							/>
						</>
					)}
					{data.required_documents.length > 0 && (
						<section
							className="flex flex-col gap-3"
							aria-label="Verification documents"
						>
							<h2 className="text-lg font-semibold">Verification documents</h2>
							{data.required_documents
								.filter((type) => Object.hasOwn(evidenceLabels, type))
								.map((type) => (
									<ProviderEvidenceForm
										key={type}
										type={type}
										document={data.documents.find((document) => document.type === type)}
										canUpload={actions.has("upload_document")}
										canRemove={actions.has("delete_document")}
										run={run}
									/>
								))}
						</section>
					)}
					{actions.has("submit") && (
						<IdentityForm
							label={data.approval_status === "rejected" ? "Resubmit for review" : "Submit for review"}
							onSubmit={() => {
								if (
									window.confirm(
										"Submit your application? You cannot edit it while it is under review.",
									)
								) {
									return run(providerIdentity.submit, "Application submitted for review.");
								}
							}}
						/>
					)}
					{notice && (
						<p
							role="status"
							className="text-sm"
						>
							{notice}
						</p>
					)}
				</>
			)}
			<Link
				className="text-sm underline"
				to="/provider/onboarding/security"
			>
				Account Security
			</Link>
			<IdentityForm
				label="Sign out"
				onSubmit={signOut}
			/>
		</IdentityPanel>
	);
}

export function Component() {
	return (
		<ProviderAccessGate>
			{(user) => (
				<Application
					key={user.id}
					userId={user.id}
				/>
			)}
		</ProviderAccessGate>
	);
}
