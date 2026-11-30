import { useState } from "react";
import { Bell, Check, Copy, Moon, Plus, Sun } from "lucide-react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { api } from "../api/client";
import { setUser, store } from "../store";
import {
  Avatar,
  Badge,
  Boundary,
  dateLabel,
  Empty,
  Field,
  FormError,
  Modal,
  roles,
  useAction,
  useResource,
  useToast,
} from "../components/ui";

const roleName = {
  admin: "Admin",
  manager: "Project manager",
  developer: "Developer",
};

export function Team({ workspace }) {
  const [invite, setInvite] = useState(false);
  const [url, setUrl] = useState("");
  const [remove, setRemove] = useState(null);
  const toast = useToast();
  const user = useSelector((state) => state.session.user);
  const membersPath = "/workspaces/" + workspace.id + "/members";
  const resource = useResource(
    () => api.get(membersPath).then((r) => r.data),
    [workspace.id],
  );
  const changeRole = useAction(() => {
    toast("Role updated.");
    resource.reload();
  });
  const removeMember = useAction(() => {
    toast("Member removed.");
    setRemove(null);
    resource.reload();
  });
  const createInvite = useAction((data) => {
    setUrl(data.url);
    toast("Invitation created.");
  });
  function inviteDialog() {
    setUrl("");
    setInvite(true);
  }
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Team</h1>
          <p>Manage the people and roles in {workspace.name}.</p>
        </div>
        {workspace.role === "admin" && (
          <button className="primary" onClick={inviteDialog}>
            <Plus size={17} /> Invite member
          </button>
        )}
      </div>
      <FormError error={changeRole.error} />
      <Boundary resource={resource}>
        {(people) => (
          <div className="panel table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Email</th>
                  <th>Workspace role</th>
                  {workspace.role === "admin" && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.id}>
                    <td>
                      <span className="person">
                        <Avatar name={person.name} />
                        <strong>{person.name}</strong>
                        {person.id === user.id && <small>(you)</small>}
                      </span>
                    </td>
                    <td>{person.email}</td>
                    <td>
                      {workspace.role === "admin" && person.id !== user.id ? (
                        <select
                          aria-label={"Role for " + person.name}
                          value={person.role}
                          disabled={changeRole.pending}
                          onChange={(event) => {
                            const role = event.target.value;
                            changeRole.run(() =>
                              api.patch(membersPath + "/" + person.id, {
                                role,
                              }),
                            );
                          }}
                        >
                          {roles.map((role) => (
                            <option key={role} value={role}>
                              {roleName[role]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        roleName[person.role]
                      )}
                    </td>
                    {workspace.role === "admin" && (
                      <td>
                        {person.id !== user.id && (
                          <button onClick={() => setRemove(person)}>
                            Remove
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Boundary>
      {invite && (
        <Modal title="Invite a team member" onClose={() => setInvite(false)}>
          {url ? (
            <div className="form">
              <p>This link can be used once and expires in three days.</p>
              <Field label="Invitation link">
                <input
                  value={url}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </Field>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    toast("Invitation copied.");
                  } catch {
                    toast("Select the link to copy it.", true);
                  }
                }}
              >
                <Copy size={16} /> Copy link
              </button>
            </div>
          ) : (
            <form
              className="form"
              onSubmit={(event) => {
                event.preventDefault();
                const role = new FormData(event.currentTarget).get("role");
                createInvite.run(() =>
                  api.post("/workspaces/" + workspace.id + "/invitations", {
                    role,
                  }),
                );
              }}
            >
              <Field label="Workspace role">
                <select name="role">
                  {roles.map((role) => (
                    <option key={role} value={role}>
                      {roleName[role]}
                    </option>
                  ))}
                </select>
              </Field>
              <FormError error={createInvite.error} />
              <button className="primary" disabled={createInvite.pending}>
                Create invitation link
              </button>
            </form>
          )}
        </Modal>
      )}
      {remove && (
        <Modal title="Remove workspace member?" onClose={() => setRemove(null)}>
          <p>
            {remove.name} will lose access to the workspace. Their assigned
            issues will become unassigned.
          </p>
          <FormError error={removeMember.error} />
          <div className="actions">
            <button onClick={() => setRemove(null)}>Cancel</button>
            <button
              className="danger"
              disabled={removeMember.pending}
              onClick={() =>
                removeMember.run(() =>
                  api.delete(membersPath + "/" + remove.id),
                )
              }
            >
              Remove member
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function Notifications({ workspace }) {
  const [unread, setUnread] = useState(false);
  const resource = useResource(
    () =>
      api
        .get("/notifications", { params: { workspace_id: workspace.id } })
        .then((r) => r.data),
    [workspace.id],
  );
  const action = useAction(() => resource.reload());
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Notifications</h1>
          <p>Assignments, mentions, issue updates and deadline reminders.</p>
        </div>
      </div>
      <div className="tabs">
        <button
          className={!unread ? "selected" : ""}
          onClick={() => setUnread(false)}
        >
          All
        </button>
        <button
          className={unread ? "selected" : ""}
          onClick={() => setUnread(true)}
        >
          Unread
        </button>
      </div>
      <FormError error={action.error} />
      <Boundary resource={resource}>
        {(items) => {
          const filtered = items.filter((item) => !unread || !item.read);
          return filtered.length ? (
            <ul className="panel notification-list">
              {filtered.map((item) => (
                <li key={item.id}>
                  <span
                    className={
                      "notification-icon " + (item.read ? "" : "unread")
                    }
                  >
                    <Bell size={17} />
                  </span>
                  <div>
                    <Link to={"/w/" + workspace.id + "/tasks/" + item.task_id}>
                      {item.message}
                    </Link>
                    <small>{dateLabel(item.created_at)}</small>
                  </div>
                  <button
                    disabled={action.pending}
                    onClick={() =>
                      action.run(() =>
                        api.patch("/notifications/" + item.id, null, {
                          params: { read: !item.read },
                        }),
                      )
                    }
                  >
                    {item.read ? "Mark unread" : "Mark read"}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              {unread
                ? "You have no unread notifications."
                : "You’re all caught up."}
            </Empty>
          );
        }}
      </Boundary>
    </>
  );
}

export function Profile() {
  const toast = useToast();
  const user = useSelector((state) => state.session.user);
  const save = useAction((data) => {
    store.dispatch(setUser(data));
    toast("Profile saved.");
  });
  return (
    <>
      <div className="page-header">
        <div>
          <h1>My profile</h1>
          <p>Update how your name appears across TeamFlow.</p>
        </div>
      </div>
      <section className="panel settings-panel profile-panel">
        <div className="person">
          <Avatar name={user.name} />
          <strong>{user.name}</strong>
        </div>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            const name = new FormData(event.currentTarget).get("name");
            save.run(() => api.patch("/users/me", { name }));
          }}
        >
          <Field label="Name">
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={user.name}
            />
          </Field>
          <Field label="Email address">
            <input type="email" value={user.email} readOnly />
          </Field>
          <FormError error={save.error} />
          <button className="primary" disabled={save.pending}>
            Save profile
          </button>
        </form>
      </section>
    </>
  );
}

export function Settings({ workspace, onChange, theme, setTheme }) {
  const toast = useToast();
  const labels = useResource(
    () =>
      api
        .get("/labels", { params: { workspace_id: workspace.id } })
        .then((r) => r.data),
    [workspace.id],
  );
  const rename = useAction(() => {
    onChange();
    toast("Workspace renamed.");
  });
  const create = useAction(() => {
    labels.reload();
    toast("Label created.");
  });
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Manage appearance, workspace details and issue labels.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="panel settings-panel">
          <h2>Appearance</h2>
          <p className="muted">Choose a theme for this browser.</p>
          <div className="actions" role="group" aria-label="Theme">
            {[
              ["light", Sun],
              ["dark", Moon],
            ].map(([value, Icon]) => (
              <button
                key={value}
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
              >
                <Icon size={16} /> {value === "light" ? "Light" : "Dark"}{" "}
                {theme === value && <Check size={14} />}
              </button>
            ))}
          </div>
        </section>
        {workspace.role === "admin" && (
          <section className="panel settings-panel">
            <h2>Workspace details</h2>
            <form
              className="form"
              onSubmit={(event) => {
                event.preventDefault();
                const name = new FormData(event.currentTarget).get("name");
                rename.run(() =>
                  api.patch("/workspaces/" + workspace.id, { name }),
                );
              }}
            >
              <Field label="Workspace name">
                <input
                  required
                  maxLength={100}
                  name="name"
                  defaultValue={workspace.name}
                />
              </Field>
              <FormError error={rename.error} />
              <button className="primary" disabled={rename.pending}>
                Save workspace
              </button>
            </form>
          </section>
        )}
        <section className="panel settings-panel">
          <h2>Issue labels</h2>
          <Boundary resource={labels}>
            {(items) =>
              items.length ? (
                <div className="actions">
                  {items.map((item) => (
                    <Badge value={item.name} key={item.id} />
                  ))}
                </div>
              ) : (
                <p className="muted">No labels yet.</p>
              )
            }
          </Boundary>
          {workspace.role !== "developer" && (
            <form
              className="form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const name = new FormData(form).get("name");
                create.run(async () => {
                  const result = await api.post(
                    "/labels",
                    { name },
                    { params: { workspace_id: workspace.id } },
                  );
                  form.reset();
                  return result;
                });
              }}
            >
              <Field label="New label">
                <input required maxLength={40} name="name" />
              </Field>
              <FormError error={create.error} />
              <button disabled={create.pending}>
                <Plus size={16} /> Add label
              </button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
