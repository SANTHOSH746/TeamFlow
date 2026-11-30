import { lazy, useState } from "react";
import {
  CalendarDays,
  Grid2X2,
  Layers3,
  List,
  Plus,
  Settings2,
} from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import {
  Avatar,
  Badge,
  Boundary,
  dateLabel,
  Empty,
  Field,
  FormError,
  Modal,
  Options,
  priorities,
  projectStates,
  useAction,
  useResource,
  useToast,
} from "../components/ui";
import { Issues } from "./Issues";
const Overview = lazy(() => import("./Overview"));

const projectBase = (workspace) => "/w/" + workspace.id + "/projects";

function ProjectForm({ workspace, project, close, reload }) {
  const toast = useToast();
  const people = useResource(
    () =>
      api.get("/workspaces/" + workspace.id + "/members").then((r) => r.data),
    [workspace.id],
  );
  const action = useAction(() => {
    toast(project ? "Project saved." : "Project created.");
    reload();
    close();
  });
  return (
    <Modal title={project ? "Edit project" : "New project"} onClose={close}>
      <Boundary resource={people}>
        {(members) => (
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const body = Object.fromEntries(fields);
              delete body.member_ids;
              body.manager_id = Number(body.manager_id);
              body.start_date = body.start_date || null;
              body.deadline = body.deadline || null;
              if (!project)
                body.member_ids = fields.getAll("member_ids").map(Number);
              action.run(() =>
                project
                  ? api.patch("/projects/" + project.id, body)
                  : api.post("/projects", body, {
                      params: { workspace_id: workspace.id },
                    }),
              );
            }}
          >
            <Field label="Project name">
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={project?.name}
              />
            </Field>
            <Field label="Description">
              <textarea
                name="description"
                rows={3}
                defaultValue={project?.description}
              />
            </Field>
            <div className="form-grid">
              <Field label="Status">
                <select
                  name="status"
                  defaultValue={project?.status || "Planned"}
                >
                  <Options
                    values={
                      project
                        ? projectStates
                        : projectStates.filter(
                            (status) => status !== "Archived",
                          )
                    }
                  />
                </select>
              </Field>
              <Field label="Priority">
                <select
                  name="priority"
                  defaultValue={project?.priority || "Medium"}
                >
                  <Options values={priorities} />
                </select>
              </Field>
              <Field label="Start date">
                <input
                  name="start_date"
                  type="date"
                  defaultValue={project?.start_date || ""}
                />
              </Field>
              <Field label="Deadline">
                <input
                  name="deadline"
                  type="date"
                  defaultValue={project?.deadline || ""}
                />
              </Field>
            </div>
            <Field label="Project manager">
              <select
                name="manager_id"
                defaultValue={project?.manager_id || "0"}
              >
                {!project && <option value="0">Myself</option>}
                {members
                  .filter((member) => member.role !== "developer")
                  .map((member) => (
                    <option value={member.id} key={member.id}>
                      {member.name}
                    </option>
                  ))}
              </select>
            </Field>
            {!project && (
              <Field label="Project members (optional)">
                <select multiple name="member_ids">
                  {members.map((member) => (
                    <option value={member.id} key={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <FormError error={action.error} />
            <div className="actions">
              <button type="button" onClick={close}>
                Cancel
              </button>
              <button className="primary" disabled={action.pending}>
                {project ? "Save project" : "Create project"}
              </button>
            </div>
          </form>
        )}
      </Boundary>
    </Modal>
  );
}

export function Projects({ workspace }) {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState("All");
  const manage = workspace.role !== "developer";
  const resource = useResource(
    () =>
      api
        .get("/projects", { params: { workspace_id: workspace.id } })
        .then((r) => r.data),
    [workspace.id],
  );
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p>Plan releases and track work across your workspace.</p>
        </div>
        {manage && (
          <button
            className="primary"
            onClick={() => setParams({ create: "1" })}
          >
            <Plus size={17} /> New project
          </button>
        )}
      </div>
      <div className="toolbar">
        <select
          aria-label="Filter projects by status"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <Options values={["All", ...projectStates]} />
        </select>
      </div>
      <Boundary resource={resource}>
        {(projects) => {
          const matching = projects.filter(
            (project) => filter === "All" || project.status === filter,
          );
          return matching.length ? (
            <div className="project-grid">
              {matching.map((project, index) => (
                <article className="panel project-card" key={project.id}>
                  <div className="project-card-top">
                    <span
                      className={"project-icon project-color-" + (index % 3)}
                    >
                      <Layers3 size={20} />
                    </span>
                    <Badge value={project.status} />
                  </div>
                  <h2>
                    <Link to={projectBase(workspace) + "/" + project.id}>
                      {project.name}
                    </Link>
                  </h2>
                  <p>{project.description || "No description."}</p>
                  <div className="progress-summary">
                    <progress
                      max="100"
                      value={project.progress}
                      aria-label={project.name + " completion"}
                    />
                    <span>{project.progress}%</span>
                  </div>
                  <footer>
                    <span>
                      {project.task_count}{" "}
                      {project.task_count === 1 ? "issue" : "issues"}
                    </span>
                    <span>
                      <CalendarDays size={14} /> {dateLabel(project.deadline)}
                    </span>
                  </footer>
                </article>
              ))}
            </div>
          ) : (
            <Empty>
              {projects.length
                ? "No projects match this status."
                : "No projects yet."}
            </Empty>
          );
        }}
      </Boundary>
      {manage && params.get("create") === "1" && (
        <ProjectForm
          workspace={workspace}
          reload={resource.reload}
          close={() => setParams({})}
        />
      )}
    </>
  );
}

function ProjectPeople({ workspace, project }) {
  const toast = useToast();
  const people = useResource(async () => {
    const [members, projectMembers] = await Promise.all([
      api.get("/workspaces/" + workspace.id + "/members"),
      api.get("/projects/" + project.id + "/members"),
    ]);
    return { all: members.data, assigned: projectMembers.data };
  }, [workspace.id, project.id]);
  const [confirm, setConfirm] = useState(null);
  const action = useAction(() => {
    toast("Project members updated.");
    setConfirm(null);
    people.reload();
  });
  return (
    <article className="panel settings-panel">
      <h2>Project members</h2>
      <Boundary resource={people}>
        {({ all, assigned }) => {
          const available = all.filter(
            (person) => !assigned.includes(person.id),
          );
          return (
            <>
              {!!available.length && (
                <form
                  className="toolbar"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const id = new FormData(event.currentTarget).get("uid");
                    action.run(() =>
                      api.post("/projects/" + project.id + "/members/" + id),
                    );
                  }}
                >
                  <select name="uid" required aria-label="Workspace member">
                    <option value="">Choose a member</option>
                    {available.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                  <button disabled={action.pending}>
                    <Plus size={16} /> Add member
                  </button>
                </form>
              )}
              <FormError error={action.error} />
              <ul className="people-list">
                {all
                  .filter((person) => assigned.includes(person.id))
                  .map((person) => (
                    <li key={person.id}>
                      <Avatar name={person.name} />
                      <span>{person.name}</span>
                      {project.manager_id === person.id ? (
                        <span className="muted">Project manager</span>
                      ) : (
                        <button onClick={() => setConfirm(person)}>
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </>
          );
        }}
      </Boundary>
      {confirm && (
        <Modal title="Remove project member?" onClose={() => setConfirm(null)}>
          <p>
            Remove {confirm.name} from {project.name}?
          </p>
          <FormError error={action.error} />
          <div className="actions">
            <button onClick={() => setConfirm(null)}>Cancel</button>
            <button
              className="danger"
              disabled={action.pending}
              onClick={() =>
                action.run(() =>
                  api.delete(
                    "/projects/" + project.id + "/members/" + confirm.id,
                  ),
                )
              }
            >
              Remove member
            </button>
          </div>
        </Modal>
      )}
    </article>
  );
}

export function ProjectDetails({ workspace, board = false }) {
  const { pid } = useParams();
  const [params] = useSearchParams();
  const tab = params.get("view") || "issues";
  const [updatedProject, setUpdatedProject] = useState(null);
  const [edit, setEdit] = useState(false);
  const [archive, setArchive] = useState(false);
  const toast = useToast();
  const resource = useResource(
    () =>
      api.get("/projects/" + pid).then(({ data }) => {
        if (data.workspace_id !== workspace.id)
          throw {
            response: {
              data: {
                detail: "This project belongs to a different workspace.",
              },
            },
          };
        return data;
      }),
    [pid, workspace.id],
  );
  const archiveAction = useAction(() => {
    toast("Project archived.");
    setArchive(false);
    setUpdatedProject(null);
    resource.reload();
  });
  return (
    <Boundary resource={resource}>
      {(project) => {
        const manage = workspace.role !== "developer";
        const path = projectBase(workspace) + "/" + project.id;
        const progress =
          updatedProject?.id === project.id
            ? updatedProject.progress
            : project.progress;
        function refreshProgress() {
          api
            .get("/projects/" + project.id)
            .then(({ data }) => setUpdatedProject(data))
            .catch(() => {});
        }
        return (
          <>
            <div className="page-header">
              <div>
                <Link className="breadcrumb" to={projectBase(workspace)}>
                  Projects
                </Link>
                <h1>{project.name}</h1>
                {project.description && <p>{project.description}</p>}
              </div>
              {manage && (
                <button onClick={() => setEdit(true)}>
                  <Settings2 size={16} /> Edit project
                </button>
              )}
            </div>
            <div className="project-meta">
              <Badge value={project.status} />
              <Badge value={project.priority} />
              <span>
                <CalendarDays size={15} /> Deadline{" "}
                {dateLabel(project.deadline)}
              </span>
              <strong>{progress}% complete</strong>
            </div>
            <div className="tabs" role="navigation" aria-label="Project views">
              <Link
                to={path}
                className={!board && tab === "issues" ? "selected" : ""}
              >
                <List size={16} /> Issues
              </Link>
              <Link to={path + "/board"} className={board ? "selected" : ""}>
                <Grid2X2 size={16} /> Board
              </Link>
              <Link
                to={path + "?view=analytics"}
                className={!board && tab === "analytics" ? "selected" : ""}
              >
                Analytics
              </Link>
              {manage && (
                <Link
                  to={path + "?view=members"}
                  className={!board && tab === "members" ? "selected" : ""}
                >
                  Members
                </Link>
              )}
              {manage && project.status !== "Archived" && (
                <button
                  className="archive-link"
                  onClick={() => setArchive(true)}
                >
                  Archive project
                </button>
              )}
            </div>
            {!board && tab === "analytics" ? (
              <Overview
                workspace={workspace}
                project={project}
                scope="project"
                embedded
              />
            ) : !board && tab === "members" && manage ? (
              <ProjectPeople workspace={workspace} project={project} />
            ) : (
              <Issues
                key={project.id + ":" + (board ? "board" : "issues")}
                workspace={workspace}
                project={project}
                mode={board ? "board" : "list"}
                onIssuesChanged={refreshProgress}
                compact
              />
            )}
            {edit && (
              <ProjectForm
                workspace={workspace}
                project={project}
                reload={() => {
                  setUpdatedProject(null);
                  resource.reload();
                }}
                close={() => setEdit(false)}
              />
            )}
            {archive && (
              <Modal title="Archive project?" onClose={() => setArchive(false)}>
                <p>
                  {project.name} will remain available for reference. You can
                  reopen it from project settings.
                </p>
                <FormError error={archiveAction.error} />
                <div className="actions">
                  <button onClick={() => setArchive(false)}>Cancel</button>
                  <button
                    className="danger"
                    disabled={archiveAction.pending}
                    onClick={() =>
                      archiveAction.run(() =>
                        api.patch("/projects/" + project.id, {
                          status: "Archived",
                        }),
                      )
                    }
                  >
                    Archive project
                  </button>
                </div>
              </Modal>
            )}
          </>
        );
      }}
    </Boundary>
  );
}
