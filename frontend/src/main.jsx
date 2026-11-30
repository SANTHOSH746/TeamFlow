import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Provider, useSelector } from "react-redux";
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  Bell,
  ChartNoAxesCombined,
  ChevronsUpDown,
  CircleUser,
  ClipboardList,
  Folders,
  House,
  Layers3,
  LogOut,
  PanelLeft,
  Settings as SettingsIcon,
  UsersRound,
  X,
} from "lucide-react";
import { api, describe, restoreSession, signOut } from "./api/client";
import {
  Avatar,
  Boundary,
  ToastProvider,
  useResource,
  useToast,
} from "./components/ui";
import {
  Join,
  Landing,
  Mark,
  Missing,
  Protected,
  SignIn,
  Workspaces,
} from "./pages/Access";
import { Issues, TaskDetails } from "./pages/Issues";
import { ProjectDetails, Projects } from "./pages/Projects";
import { Notifications, Profile, Settings, Team } from "./pages/Workspace";
import { store } from "./store";
import "./styles.css";

const Overview = lazy(() => import("./pages/Overview"));

const mainLinks = [
  ["", "Dashboard", House],
  ["/projects", "Projects", Folders],
  ["/my-tasks", "My Tasks", ClipboardList],
  ["/team", "Team", UsersRound],
  ["/analytics", "Analytics", ChartNoAxesCombined],
  ["/notifications", "Notifications", Bell],
  ["/settings", "Settings", SettingsIcon],
];

function useTheme() {
  const [theme, setTheme] = useState(
    () => localStorage.getItem("teamflow.theme") || "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("teamflow.theme", theme);
  }, [theme]);
  return [theme, setTheme];
}

function WorkspaceShell({ theme, setTheme }) {
  const { wid } = useParams();
  const resource = useResource(
    () => api.get("/workspaces").then((r) => r.data),
    [wid],
  );
  return (
    <Boundary resource={resource}>
      {(workspaces) => {
        const workspace = workspaces.find((item) => item.id === Number(wid));
        return workspace ? (
          <WorkspaceLayout
            key={workspace.id}
            workspace={workspace}
            workspaces={workspaces}
            reload={resource.reload}
            theme={theme}
            setTheme={setTheme}
          />
        ) : (
          <Navigate replace to="/unauthorized" />
        );
      }}
    </Boundary>
  );
}

function WorkspaceLayout({ workspace, workspaces, reload, theme, setTheme }) {
  const [collapsed, setCollapsed] = useState(
    () => window.matchMedia("(max-width: 730px)").matches,
  );
  useEffect(() => {
    const viewport = window.matchMedia("(max-width: 730px)");
    const resize = ({ matches }) => setCollapsed(matches);
    viewport.addEventListener("change", resize);
    return () => viewport.removeEventListener("change", resize);
  }, []);
  function closeOnMobile() {
    if (window.matchMedia("(max-width: 730px)").matches) setCollapsed(true);
  }
  const base = "/w/" + workspace.id;
  const user = useSelector((state) => state.session.user);
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const path = location.pathname.slice(base.length);
  const label =
    mainLinks.find(
      ([url]) => url === path || (url && path.startsWith(url + "/")),
    )?.[1] || (path.startsWith("/tasks/") ? "Issue details" : "My profile");
  return (
    <div className={collapsed ? "app-shell collapsed" : "app-shell"}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside
        className="sidebar"
        id="workspace-sidebar"
        onKeyDown={(event) => {
          if (event.key === "Escape") closeOnMobile();
        }}
      >
        <div className="sidebar-brand-row">
          <Link
            to={base}
            onClick={closeOnMobile}
            className="sidebar-logo"
            title="TeamFlow"
          >
            <Mark />
          </Link>
          {!collapsed && (
            <button
              className="icon-button sidebar-close"
              aria-label="Close navigation"
              onClick={() => setCollapsed(true)}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="workspace-switch">
          <span className="workspace-avatar">
            <Layers3 size={17} />
          </span>
          <div>
            <strong>{workspace.name}</strong>
            <small>
              {workspace.role === "manager"
                ? "Project manager"
                : workspace.role === "admin"
                  ? "Admin"
                  : "Developer"}
            </small>
          </div>
          <ChevronsUpDown className="workspace-chevrons" size={15} />
          <select
            aria-label="Switch workspace"
            title="Switch workspace"
            value={workspace.id}
            onChange={(event) =>
              navigate(
                event.target.value === "all"
                  ? "/workspaces"
                  : "/w/" + event.target.value,
              )
            }
          >
            {workspaces.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            <option value="all">View all workspaces</option>
          </select>
        </div>
        <nav aria-label="Workspace" className="main-nav">
          {mainLinks.map(([url, text, Icon]) => (
            <NavLink
              key={text}
              to={base + url}
              end={!url}
              title={text}
              onClick={closeOnMobile}
            >
              <Icon size={18} />
              <span>{text}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-account">
          <Link to={base + "/profile"} title="My profile">
            <Avatar name={user.name} />
            <span>
              <strong>{user.name}</strong>
              <small>My profile</small>
            </span>
          </Link>
          <button
            className="icon-button"
            aria-label="Sign out"
            title="Sign out"
            onClick={async () => {
              try {
                await signOut();
                navigate("/login");
              } catch (error) {
                toast(describe(error), true);
              }
            }}
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button"
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-controls="workspace-sidebar"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            <PanelLeft size={19} />
          </button>
          <div className="topbar-crumb">
            <Link to={base}>{workspace.name}</Link>
            <span>/</span>
            <strong>{label}</strong>
          </div>
          <div className="topbar-actions">
            <Link
              className="icon-button"
              aria-label="Notifications"
              to={base + "/notifications"}
            >
              <Bell size={19} />
            </Link>
            <Link
              className="icon-button"
              aria-label="My profile"
              to={base + "/profile"}
            >
              <CircleUser size={20} />
            </Link>
          </div>
        </header>
        <main id="main" className="content" tabIndex={-1}>
          <Suspense
            fallback={
              <div className="empty" role="status">
                Loading view…
              </div>
            }
          >
            <Routes>
              <Route index element={<Overview workspace={workspace} />} />
              <Route
                path="projects"
                element={<Projects workspace={workspace} />}
              />
              <Route
                path="projects/:pid"
                element={<ProjectDetails workspace={workspace} />}
              />
              <Route
                path="projects/:pid/board"
                element={<ProjectDetails workspace={workspace} board />}
              />
              <Route
                path="tasks/:tid"
                element={<TaskDetails workspace={workspace} />}
              />
              <Route
                path="my-tasks"
                element={<Issues workspace={workspace} mode="mine" />}
              />
              <Route path="team" element={<Team workspace={workspace} />} />
              <Route
                path="analytics"
                element={
                  <Overview
                    workspace={workspace}
                    scope={
                      workspace.role === "developer" ? "personal" : "analytics"
                    }
                  />
                }
              />
              <Route
                path="notifications"
                element={<Notifications workspace={workspace} />}
              />
              <Route path="profile" element={<Profile />} />
              <Route
                path="settings"
                element={
                  <Settings
                    workspace={workspace}
                    onChange={reload}
                    theme={theme}
                    setTheme={setTheme}
                  />
                }
              />
              <Route path="*" element={<Missing />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function App() {
  const [theme, setTheme] = useTheme();
  useEffect(() => {
    restoreSession();
  }, []);
  return (
    <ToastProvider>
      <Routes>
        <Route index element={<Landing />} />
        <Route path="login" element={<SignIn key="login" />} />
        <Route
          path="register"
          element={<SignIn key="register" registration />}
        />
        <Route
          path="workspaces"
          element={
            <Protected>
              <Workspaces />
            </Protected>
          }
        />
        <Route
          path="join"
          element={
            <Protected>
              <Join />
            </Protected>
          }
        />
        <Route
          path="w/:wid/*"
          element={
            <Protected>
              <WorkspaceShell theme={theme} setTheme={setTheme} />
            </Protected>
          }
        />
        <Route path="unauthorized" element={<Missing forbidden />} />
        <Route path="*" element={<Missing />} />
      </Routes>
    </ToastProvider>
  );
}

createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </Provider>,
);
