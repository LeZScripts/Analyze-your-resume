import { useEffect, useState } from "react";
import { api } from "./api";

export default function AccountPanel({ account, onAccount, onOpen, onDelete, latestId }) {
  const [mode, setMode] = useState("login");
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (account) api.get("/history").then(({data}) => {
      if (active) setRows(data);
    }).catch(() => { if (active) setError("Could not load history. Try signing in again."); });
    return () => { active = false; };
  }, [account, latestId]);
  async function action(fn) {
    setBusy(true);
    setError("");
    try { await fn(); }
    catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Request failed. Check your inputs and try again.");
    } finally { setBusy(false); }
  }
  function authenticate(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    action(async () => {
      const {data} = await api.post("/account/" + mode, body);
      sessionStorage.setItem("matcher-account", JSON.stringify(data));
      onAccount(data);
    });
  }
  return <details className="account"><summary>{account ? `Private history · ${account.username}` : "Sign in for private history"}</summary>
    {account ? <>
      <button className="secondary" disabled={busy} onClick={() => action(async () => {
        await api.post("/account/logout");
        sessionStorage.removeItem("matcher-account"); setRows([]); onAccount(null);
      })}>Sign out</button>
      {rows.length === 0 && <p>Your signed-in analyses will appear here.</p>}
      {rows.map(row => <div className="history-row" key={row.id}>
        <button className="secondary" disabled={busy} onClick={() => action(async () => onOpen((await api.get("/history/" + row.id)).data))}>#{row.id} · {row.title}</button>
        <button className="secondary" disabled={busy} onClick={() => {
          if (window.confirm("Delete this saved analysis?")) action(async () => {
            await api.delete("/history/" + row.id); setRows(list => list.filter(item => item.id !== row.id)); onDelete(row.id);
          });
        }}>Delete</button></div>)}
    </> : <form onSubmit={authenticate} className="account-form">
      <label>Username<input name="username" required minLength={3} maxLength={64} pattern="[a-zA-Z0-9_.\-]+" autoComplete="username" /></label>
      <label>Password<input name="password" required type="password" minLength={8} maxLength={128} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
      <button className="primary" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "New account" : "Use existing account"}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
