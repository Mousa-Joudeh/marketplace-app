import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { homepageSearchPath } from "../../../config/customer-catalog.js";
import { request } from "../../../services/api/client.js";
import { CustomerSearchModal } from "./customer-search-modal.jsx";
import { searchCategory, searchTerm } from "./marketplace-search.js";
import { addHistory, historyKey, readHistory, writeHistory } from "./search-history.js";

const SearchContext = createContext({ openSearch() {}, searching: false });

export function useCustomerSearch() {
	return useContext(SearchContext);
}

async function resolveHistoryKey(signal) {
	try {
		const identity = await request("/api/user", { signal });
		return identity ? await historyKey(identity) : null;
	} catch (error) {
		return error.status === 401 ? await historyKey(null) : null;
	}
}

export function CustomerSearchProvider({ children }) {
	const location = useLocation();
	const navigate = useNavigate();
	const params = new URLSearchParams(location.search);
	const query = searchTerm(params.get("q"));
	const category = searchCategory(params.get("type"));
	const [session, setSession] = useState(null);
	const [dismissed, dismiss] = useState(null);
	const [identityEpoch, recheckIdentity] = useState(0);
	const [history, setHistory] = useState({ key: null, epoch: -1, rows: [] });
	const trigger = useRef(null);
	const open =
		dismissed !== location.key && (session?.key === location.key || (location.pathname === "/" && Boolean(query)));
	const historyReady = history.epoch === identityEpoch;

	useEffect(() => {
		if (!open) return;
		const controller = new AbortController();
		const check = async () => {
			const key = await resolveHistoryKey(controller.signal);
			if (!controller.signal.aborted) setHistory({ key, epoch: identityEpoch, rows: readHistory(key) });
		};
		check();
		const verify = () => {
			if (!document.hidden) recheckIdentity((value) => value + 1);
		};
		window.addEventListener("focus", verify);
		document.addEventListener("visibilitychange", verify);
		return () => {
			controller.abort();
			window.removeEventListener("focus", verify);
			document.removeEventListener("visibilitychange", verify);
		};
	}, [open, identityEpoch]);

	useEffect(() => {
		const key = history.key;
		if (!open || !historyReady || !key) return;
		const syncHistory = (event) => {
			if (event.key === key || event.key === null) {
				setHistory((current) => (current.key === key ? { ...current, rows: readHistory(key) } : current));
			}
		};
		window.addEventListener("storage", syncHistory);
		return () => window.removeEventListener("storage", syncHistory);
	}, [open, historyReady, history.key]);

	function openSearch(event, entry) {
		trigger.current =
			event?.nativeEvent?.submitter ??
			(event?.currentTarget?.tagName === "FORM"
				? event.currentTarget.querySelector("input")
				: event?.currentTarget) ??
			document.activeElement;
		recheckIdentity((value) => value + 1);
		dismiss(null);
		setSession({
			key: location.key,
			query: entry ? searchTerm(entry.query) : query,
			category: entry ? searchCategory(entry.category) : category,
		});
	}

	function updateHistory(rows) {
		if (!historyReady) return;
		writeHistory(history.key, rows);
		setHistory({ ...history, rows });
	}

	function submit(value, type, destination) {
		const term = searchTerm(value);
		if (!term) return;
		const selected = searchCategory(type);
		const entry = { query: term, category: selected };
		if (historyReady) updateHistory(addHistory(history.key ? readHistory(history.key) : history.rows, entry));
		else
			void resolveHistoryKey().then((key) => {
				if (key) writeHistory(key, addHistory(readHistory(key), entry));
			});
		const search = new URLSearchParams({ q: term });
		if (selected !== "all") search.set("type", selected);
		setSession(null);
		dismiss(location.key);
		navigate(destination ?? { pathname: homepageSearchPath(), search: search.toString() });
	}

	return (
		<SearchContext.Provider value={{ openSearch, searching: open }}>
			{children}
			<CustomerSearchModal
				open={open}
				locationKey={location.key}
				initialQuery={session?.key === location.key ? session.query : query}
				initialCategory={session?.key === location.key ? session.category : category}
				onClose={() => {
					setSession(null);
					dismiss(location.key);
					recheckIdentity((value) => value + 1);
				}}
				onSubmit={submit}
				trigger={trigger}
				history={historyReady ? history.rows : []}
				onHistoryChange={updateHistory}
			/>
		</SearchContext.Provider>
	);
}
