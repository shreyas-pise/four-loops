import { Component, useState } from "react";
import { LiveBoard } from "./board/LiveBoard.jsx";
import { dataApi, sessionApiReady } from "./board/contracts.js";
import { errorText, isAllowedRole } from "./board/present.js";

class BoardErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { message: null };
  }

  static getDerivedStateFromError(error) {
    const message = typeof error?.message === "string" ? error.message : "The board hit an error and stopped.";
    return { message };
  }

  render() {
    if (this.state.message) {
      return (
        <main className="gate">
          <p className="eyebrow">DunderFlow</p>
          <h1>The board stopped</h1>
          <p role="alert">{this.state.message}</p>
        </main>
      );
    }
    return this.props.children;
  }
}

function Gate({ title, children }) {
  return (
    <main className="gate">
      <p className="eyebrow">DunderFlow</p>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

function SignedOut({ login, error }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);
  const shownError = localError || error;

  async function onSubmit(event) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setLocalError("Enter email and password.");
      return;
    }
    setLocalError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (caught) {
      const message = typeof caught?.message === "string" && caught.message.trim()
        ? caught.message.trim()
        : "Sign-in failed.";
      setLocalError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Gate title="Sign in">
      <p>Use the operations or receiver account for this network.</p>
      {shownError ? <p role="alert">{shownError}</p> : null}
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "Signing in" : "Sign in"}
        </button>
      </form>
    </Gate>
  );
}

function AccessDenied({ role, logout, error }) {
  return (
    <Gate title="Access denied">
      <p role="alert">This account cannot open the live board. Allowed roles are ops and receiver.</p>
      <p>Signed-in role: {role || "none"}</p>
      {error ? <p role="alert">{error}</p> : null}
      <button type="button" onClick={() => logout()}>Log out</button>
    </Gate>
  );
}

function SessionShell() {
  const session = dataApi.useSession();
  const user = session?.user ?? null;
  const loading = Boolean(session?.loading);
  const error = errorText(session?.error);

  if (loading) {
    return (
      <Gate title="Checking session">
        <p role="status">Loading the current session.</p>
        {error ? <p role="alert">{error}</p> : null}
      </Gate>
    );
  }

  if (!user) return <SignedOut login={dataApi.login} error={error} />;

  if (!isAllowedRole(user.role)) {
    return <AccessDenied role={user.role} logout={dataApi.logout} error={error} />;
  }

  if (typeof dataApi.useShipments !== "function") {
    return (
      <Gate title="Shipments are not connected">
        <p role="alert">src/data/index.js needs a named useShipments export before the board can load rows.</p>
        <button type="button" onClick={() => dataApi.logout()}>Log out</button>
      </Gate>
    );
  }

  return (
    <BoardErrorBoundary>
      <LiveBoard
        user={{ uid: user.uid, role: user.role }}
        useShipments={dataApi.useShipments}
        logout={dataApi.logout}
        sessionError={error}
      />
    </BoardErrorBoundary>
  );
}

export default function App() {
  if (!sessionApiReady(dataApi)) {
    return (
      <Gate title="Sign-in is not connected">
        <p role="alert">
          Godwin's src/data/index.js is not in this tree. The board needs named exports useSession, login, and logout.
        </p>
      </Gate>
    );
  }
  return <SessionShell />;
}
