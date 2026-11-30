import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Boxes,
  ChartNoAxesCombined,
  Layers3,
  LogOut,
  Plus,
  Workflow,
} from "lucide-react";
import { acceptSession, api, signOut } from "../api/client";
import {
  Boundary,
  Empty,
  Field,
  FormError,
  useAction,
  useResource,
} from "../components/ui";

export function Mark() {
  return (
    <span className="brand">
      <span className="brand-icon">
        <Workflow size={19} strokeWidth={2.55} />
      </span>
      TeamFlow
    </span>
  );
}

export function Landing() {
  return (
    <div className="landing">
      <header>
        <Link to="/" aria-label="TeamFlow home">
          <Mark />
        </Link>
        <nav>
          <Link to="/login">Sign in</Link>
          <Link className="button primary" to="/register">
            Get started
          </Link>
        </nav>
      </header>
      <main>
        <div className="landing-hero">
          <div className="landing-copy">
            <h1>Bring every project into focus.</h1>
            <p>
              Plan releases, track bugs, and see what’s moving across your
              engineering team in one shared workspace.
            </p>
            <div className="actions">
              <Link className="button primary" to="/register">
                Create an account
              </Link>
              <Link className="button" to="/login">
                Sign in
              </Link>
            </div>
          </div>
          <div className="landing-art" aria-hidden="true">
            <div className="art-grid">
              <div />
              <div />
              <div />
              <div />
              <div />
              <div />
              <div />
              <div />
              <div />
            </div>
            <div className="art-main">
              <Workflow size={94} strokeWidth={1.2} />
            </div>
            <div className="art-tile tile-one">
              <Layers3 size={33} />
            </div>
            <div className="art-tile tile-two">
              <ChartNoAxesCombined size={33} />
            </div>
          </div>
        </div>
        <div className="landing-features">
          <article>
            <Layers3 />
            <h2>Plan projects</h2>
            <p>Set priorities, assign owners, and track deadlines.</p>
          </article>
          <article>
            <Boxes />
            <h2>Move work forward</h2>
            <p>Update issues on a shared Kanban board.</p>
          </article>
          <article>
            <ChartNoAxesCombined />
            <h2>Measure progress</h2>
            <p>See completion trends and workload as work changes.</p>
          </article>
        </div>
      </main>
    </div>
  );
}

export function SignIn({ registration = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = params.get("next") || location.state?.from || "/workspaces";
  const destination =
    next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")
      ? next
      : "/workspaces";
  const alternate =
    (registration ? "/login" : "/register") +
    "?next=" +
    encodeURIComponent(destination);
  const action = useAction((data) => {
    acceptSession(data);
    navigate(destination, { replace: true });
  });
  return (
    <main className="auth-page">
      <Link to="/" aria-label="TeamFlow home">
        <Mark />
      </Link>
      <section className="auth-card">
        <h1>{registration ? "Create your account" : "Sign in to TeamFlow"}</h1>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            const data = Object.fromEntries(new FormData(event.currentTarget));
            action.run(() =>
              api.post(registration ? "/auth/register" : "/auth/login", data),
            );
          }}
        >
          {registration && (
            <Field label="Name">
              <input name="name" autoComplete="name" required maxLength={100} />
            </Field>
          )}
          <Field label="Email address">
            <input name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Password">
            <input
              name="password"
              type="password"
              minLength={8}
              maxLength={128}
              required
              autoComplete={registration ? "new-password" : "current-password"}
            />
          </Field>
          <FormError error={action.error} />
          <button className="primary" disabled={action.pending}>
            {action.pending
              ? "Please wait…"
              : registration
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
        <p className="muted">
          {registration ? "Already have an account?" : "New to TeamFlow?"}{" "}
          <Link to={alternate}>
            {registration ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>
    </main>
  );
}

export function Protected({ children }) {
  const session = useSelector((state) => state.session);
  const location = useLocation();
  if (!session.ready)
    return (
      <div className="empty" role="status">
        Restoring session…
      </div>
    );
  return session.user ? (
    children
  ) : (
    <Navigate
      replace
      to="/login"
      state={{ from: location.pathname + location.search }}
    />
  );
}

export function Workspaces() {
  const navigate = useNavigate();
  const resource = useResource(
    () => api.get("/workspaces").then((r) => r.data),
    [],
  );
  const logout = useAction(() => navigate("/login"));
  const create = useAction((workspace) => navigate("/w/" + workspace.id));
  return (
    <main className="auth-page">
      <Link to="/">
        <Mark />
      </Link>
      <section className="auth-card workspace-pick">
        <div className="workspace-picker-title">
          <h1>Your workspaces</h1>
          <button
            type="button"
            className="icon-button"
            aria-label="Sign out"
            title="Sign out"
            disabled={logout.pending}
            onClick={() =>
              logout.run(async () => {
                await signOut();
                return { data: null };
              })
            }
          >
            <LogOut size={17} />
          </button>
        </div>
        <FormError error={logout.error} />
        <Boundary resource={resource}>
          {(workspaces) =>
            workspaces.length ? (
              <div className="workspace-links">
                {workspaces.map((workspace) => (
                  <Link to={"/w/" + workspace.id} key={workspace.id}>
                    <span className="project-icon">
                      <Layers3 size={18} />
                    </span>
                    <strong>{workspace.name}</strong>
                    <span className="muted">{workspace.role}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty>
                Create a workspace to start organizing your projects.
              </Empty>
            )
          }
        </Boundary>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            const name = new FormData(event.currentTarget).get("name");
            create.run(() => api.post("/workspaces", { name }));
          }}
        >
          <Field label="New workspace name">
            <input name="name" required maxLength={100} />
          </Field>
          <FormError error={create.error} />
          <button className="primary" disabled={create.pending}>
            <Plus size={16} /> Create workspace
          </button>
        </form>
      </section>
    </main>
  );
}

export function Join() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const action = useAction((data) => navigate("/w/" + data.workspace_id));
  return (
    <main className="auth-page">
      <Mark />
      <section className="auth-card">
        <h1>Join a workspace</h1>
        <FormError
          error={
            action.error ||
            (!params.get("token")
              ? "This link is missing an invitation token."
              : "")
          }
        />
        <button
          className="primary"
          disabled={action.pending || !params.get("token")}
          onClick={() =>
            action.run(() =>
              api.post("/workspaces/join", { token: params.get("token") }),
            )
          }
        >
          Accept invitation
        </button>
      </section>
    </main>
  );
}

export function Missing({ forbidden = false }) {
  return (
    <main className="auth-page">
      <Link to="/">
        <Mark />
      </Link>
      <section className="auth-card">
        <h1>{forbidden ? "Access unavailable" : "Page not found"}</h1>
        <p className="muted">
          {forbidden
            ? "Choose a workspace you have permission to access."
            : "Check the address or return to your workspaces."}
        </p>
        <Link className="button" to="/workspaces">
          View workspaces
        </Link>
      </section>
    </main>
  );
}
