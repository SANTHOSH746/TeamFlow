import { useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  AlertCircle,
  Bug,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDot,
  GripVertical,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { api, describe } from "../api/client";
import {
  Avatar,
  Badge,
  Boundary,
  dateLabel,
  Empty,
  Field,
  FormError,
  issueTypes,
  Modal,
  Options,
  priorities,
  stages,
  useAction,
  useResource,
  useToast,
} from "../components/ui";

const initialFilters = {
  search: "",
  status: "",
  priority: "",
  type: "",
  label_id: "",
  project_id: "",
  sort: "board",
};

const issueIcons = {
  Bug,
  Feature: Sparkles,
  Improvement: CircleDot,
  Task: CircleCheck,
};

function listIssues(params, board) {
  if (!board) return api.get("/tasks", { params }).then(({ data }) => data);

  return api.get("/tasks", { params }).then(async ({ data }) => {
    const extraPages = Math.ceil(data.total / data.limit) - 1;
    if (extraPages <= 0) return data;
    const remaining = await Promise.all(
      Array.from({ length: extraPages }, (_, index) =>
        api.get("/tasks", { params: { ...params, page: index + 2 } }),
      ),
    );
    return {
      ...data,
      items: data.items.concat(
        remaining.flatMap(({ data: page }) => page.items),
      ),
    };
  });
}

function issueUrl(workspace, task) {
  return `/w/${workspace.id}/tasks/${task.id}`;
}

function projectUrl(workspace, project) {
  return `/w/${workspace.id}/projects/${project.id}`;
}

function IssueIcon({ type }) {
  const Icon = issueIcons[type] || CircleDot;
  return (
    <Icon
      className={`issue-type issue-type-${type.toLowerCase()}`}
      size={16}
      aria-label={type}
    />
  );
}

function TaskFilters({ board, filters, onChange, labels, projects }) {
  function change(event) {
    onChange(event.target.name, event.target.value);
  }

  return (
    <div className="issue-filters">
      <label className="issue-search">
        <Search size={16} aria-hidden="true" />
        <input
          name="search"
          aria-label="Search issues"
          placeholder="Search issues…"
          value={filters.search}
          maxLength={180}
          onChange={change}
        />
      </label>
      {!board && (
        <select
          name="status"
          aria-label="Filter by status"
          value={filters.status}
          onChange={change}
        >
          <option value="">All statuses</option>
          <Options values={stages} />
        </select>
      )}
      <select
        name="priority"
        aria-label="Filter by priority"
        value={filters.priority}
        onChange={change}
      >
        <option value="">All priorities</option>
        <Options values={priorities} />
      </select>
      <select
        name="type"
        aria-label="Filter by type"
        value={filters.type}
        onChange={change}
      >
        <option value="">All types</option>
        <Options values={issueTypes} />
      </select>
      {!!labels.length && (
        <select
          name="label_id"
          aria-label="Filter by label"
          value={filters.label_id}
          onChange={change}
        >
          <option value="">All labels</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
      )}
      {!!projects.length && (
        <select
          name="project_id"
          aria-label="Filter by project"
          value={filters.project_id}
          onChange={change}
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      )}
      {!board && (
        <select
          name="sort"
          aria-label="Sort issues"
          value={filters.sort}
          onChange={change}
        >
          <option value="board">Board order</option>
          <option value="newest">Newest</option>
          <option value="deadline">Due date</option>
        </select>
      )}
    </div>
  );
}

function IssueTable({ data, workspace, onPage }) {
  if (!data.items.length)
    return (
      <Empty>
        No issues match your filters.
        {data.page > 1 && (
          <button type="button" onClick={() => onPage(1)}>
            Back to first page
          </button>
        )}
      </Empty>
    );
  const pages = Math.ceil(data.total / data.limit);
  return (
    <>
      <div className="table-scroll">
        <table className="issue-table">
          <thead>
            <tr>
              <th scope="col">Issue</th>
              <th scope="col">Status</th>
              <th scope="col">Priority</th>
              <th scope="col">Assignee</th>
              <th scope="col">Due date</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((task) => (
              <tr key={task.id}>
                <td>
                  <Link className="issue-title" to={issueUrl(workspace, task)}>
                    <IssueIcon type={task.type} />
                    <span className="issue-id">{task.issue_id}</span>
                    <strong>{task.title}</strong>
                  </Link>
                </td>
                <td>
                  <Badge value={task.status} />
                </td>
                <td>
                  <Badge value={task.priority} />
                </td>
                <td>
                  <span className="issue-person">
                    {task.assignee && <Avatar name={task.assignee} />}
                    {task.assignee || "Unassigned"}
                  </span>
                </td>
                <td>{dateLabel(task.due_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pagination" aria-label="Issue list pages">
          <span className="muted">
            Page {data.page} of {pages} · {data.total} issues
          </span>
          <button
            type="button"
            aria-label="Previous page"
            disabled={data.page <= 1}
            onClick={() => onPage(data.page - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-label="Next page"
            disabled={data.page >= pages}
            onClick={() => onPage(data.page + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
    </>
  );
}

function KanbanCard({ workspace, task, canMove, pending, onMove }) {
  const drag = useDraggable({
    id: `issue:${task.id}`,
    data: { task },
    disabled: !canMove || pending,
  });
  const drop = useDroppable({
    id: `target:${task.id}`,
    data: { stage: task.status, taskId: task.id },
  });

  return (
    <div
      ref={drop.setNodeRef}
      className={drop.isOver ? "kanban-drop-active" : undefined}
    >
      <article
        ref={drag.setNodeRef}
        className="kanban-card"
        style={drag.isDragging ? { opacity: 0.45 } : undefined}
      >
        <div className="kanban-card-top">
          <IssueIcon type={task.type} />
          <span className="issue-id">{task.issue_id}</span>
          {canMove && (
            <button
              type="button"
              className="icon-button kanban-grab"
              style={{ touchAction: "none" }}
              ref={drag.setActivatorNodeRef}
              {...drag.listeners}
              {...drag.attributes}
              aria-label={`Drag ${task.issue_id}`}
              disabled={pending}
            >
              <GripVertical size={16} />
            </button>
          )}
        </div>
        <Link className="issue-title" to={issueUrl(workspace, task)}>
          {task.title}
        </Link>
        <div className="kanban-card-meta">
          <Badge value={task.priority} />
          {task.due_date && (
            <span>
              <CalendarDays size={14} aria-hidden="true" />{" "}
              {dateLabel(task.due_date)}
            </span>
          )}
          {task.assignee && <Avatar name={task.assignee} />}
        </div>
        {canMove && (
          <select
            className="kanban-move"
            aria-label={`Move ${task.issue_id} to status`}
            value={task.status}
            disabled={pending}
            onChange={(event) => onMove(task, event.target.value, null)}
          >
            <Options values={stages} />
          </select>
        )}
      </article>
    </div>
  );
}

function KanbanColumn({ stage, items, children }) {
  const { isOver, setNodeRef } = useDroppable({
    id: `stage:${stage}`,
    data: { stage },
  });
  return (
    <section
      className={`kanban-column${isOver ? " kanban-drop-active" : ""}`}
      ref={setNodeRef}
      aria-label={stage}
    >
      <header className="kanban-column-header">
        <h3>{stage}</h3>
        <span>{items.length}</span>
      </header>
      <div className="kanban-cards">
        {items.length ? children : <p className="muted">No issues</p>}
      </div>
    </section>
  );
}

function collision(args) {
  if (!args.pointerCoordinates) return closestCenter(args);
  const pointerTargets = pointerWithin(args);
  const cards = pointerTargets.filter(({ id }) => id.startsWith("target:"));
  return cards.length ? cards : pointerTargets;
}

function Kanban({ items, workspace, project, onIssuesChanged }) {
  const userId = useSelector((state) => state.session.user?.id);
  const [rows, setRows] = useState(items);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(null);
  const moveInFlight = useRef(false);
  const toast = useToast();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const mayMove = (task) =>
    project.status !== "Archived" &&
    (workspace.role !== "developer" || task.assignee_id === userId);

  async function move(task, stage, beforeId) {
    if (!mayMove(task) || moveInFlight.current) return;
    const previousRows = rows;
    const withoutTask = rows.filter((item) => item.id !== task.id);
    const target = withoutTask.findIndex((item) => item.id === beforeId);
    const changed = { ...task, status: stage };
    withoutTask.splice(target < 0 ? withoutTask.length : target, 0, changed);
    moveInFlight.current = true;
    setRows(withoutTask);
    setPending(true);
    try {
      const { data } = await api.patch(`/tasks/${task.id}`, {
        status: stage,
        before_id: beforeId,
      });
      setRows((list) =>
        list.map((item) => (item.id === task.id ? data : item)),
      );
      if ((task.status === "Completed") !== (stage === "Completed"))
        onIssuesChanged?.();
    } catch (error) {
      setRows(previousRows);
      toast(describe(error), true);
    } finally {
      moveInFlight.current = false;
      setPending(false);
    }
  }

  function endDrag({ active, over }) {
    setDragging(null);
    const task = active.data.current?.task;
    const destination = over?.data.current;
    if (!task || !destination || destination.taskId === task.id) return;

    let beforeId = destination.taskId ?? null;
    if (beforeId) {
      const translated = active.rect.current.translated;
      const belowCenter =
        translated &&
        translated.top + translated.height / 2 >
          over.rect.top + over.rect.height / 2;
      if (belowCenter) {
        const peers = rows.filter(
          (item) => item.status === destination.stage && item.id !== task.id,
        );
        const index = peers.findIndex((item) => item.id === beforeId);
        beforeId = peers[index + 1]?.id ?? null;
      }
    }
    move(task, destination.stage, beforeId);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={({ active }) =>
        setDragging(active.data.current?.task ?? null)
      }
      onDragEnd={endDrag}
      onDragCancel={() => setDragging(null)}
    >
      <div
        className="kanban-board"
        aria-label="Kanban board"
        aria-busy={pending}
      >
        {stages.map((stage) => {
          const column = rows.filter((item) => item.status === stage);
          return (
            <KanbanColumn key={stage} stage={stage} items={column}>
              {column.map((task) => (
                <KanbanCard
                  key={task.id}
                  workspace={workspace}
                  task={task}
                  canMove={mayMove(task)}
                  pending={pending}
                  onMove={move}
                />
              ))}
            </KanbanColumn>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
        {dragging && (
          <article className="kanban-card" aria-hidden="true">
            <div className="kanban-card-top">
              <IssueIcon type={dragging.type} />
              <span className="issue-id">{dragging.issue_id}</span>
            </div>
            <strong>{dragging.title}</strong>
            <div className="kanban-card-meta">
              <Badge value={dragging.priority} />
            </div>
          </article>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function taskFormData(form, { restricted, bug, labelsAvailable }) {
  const fields = new FormData(form);
  const optionalNumber = (name) =>
    fields.get(name) ? Number(fields.get(name)) : null;
  const core = {
    description: fields.get("description"),
    effort: optionalNumber("effort"),
  };
  if (restricted) return { ...core, status: fields.get("status") };
  return {
    ...core,
    title: fields.get("title"),
    priority: fields.get("priority"),
    type: bug ? "Bug" : fields.get("type"),
    status: bug ? "Backlog" : fields.get("status"),
    due_date: fields.get("due_date") || null,
    assignee_id: bug ? null : optionalNumber("assignee_id"),
    ...(labelsAvailable && {
      label_ids: fields.getAll("label_ids").map(Number),
    }),
  };
}

function IssueForm({
  workspace,
  project,
  projects,
  labels,
  task,
  onClose,
  onSaved,
}) {
  const [projectId, setProjectId] = useState(
    project?.id || projects[0]?.id || "",
  );
  const selectedProject =
    project || projects.find((entry) => entry.id === Number(projectId));
  const developer = workspace.role === "developer";
  const restricted = developer && !!task;
  const bug = developer && !task;
  const loadingPeople = useResource(async () => {
    if (!projectId || developer) return [];
    const [directory, members] = await Promise.all([
      api.get(`/workspaces/${workspace.id}/members`),
      api.get(`/projects/${projectId}/members`),
    ]);
    return directory.data.filter((person) => members.data.includes(person.id));
  }, [workspace.id, projectId, developer]);
  const action = useAction(onSaved);

  return (
    <Modal
      title={
        task ? `Edit ${task.issue_id}` : bug ? "Report a bug" : "New issue"
      }
      onClose={onClose}
    >
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          const payload = taskFormData(event.currentTarget, {
            restricted,
            bug,
            labelsAvailable: !!labels.length,
          });
          action.run(() =>
            task
              ? api.patch(`/tasks/${task.id}`, payload)
              : api.post(`/projects/${projectId}/tasks`, payload),
          );
        }}
      >
        {!project && (
          <Field label="Project">
            <select
              value={projectId}
              required
              onChange={(event) => setProjectId(event.target.value)}
            >
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {!restricted && (
          <Field label="Title">
            <input
              name="title"
              defaultValue={task?.title}
              maxLength={180}
              required
            />
          </Field>
        )}
        <Field label="Description">
          <textarea
            name="description"
            rows={4}
            defaultValue={task?.description}
            maxLength={20000}
          />
        </Field>
        <div className="form-grid">
          {!developer && (
            <Field label="Type">
              <select name="type" defaultValue={task?.type || "Task"}>
                <Options values={issueTypes} />
              </select>
            </Field>
          )}
          {!restricted && (
            <Field label="Priority">
              <select name="priority" defaultValue={task?.priority || "Medium"}>
                <Options values={priorities} />
              </select>
            </Field>
          )}
          {!bug && (
            <Field label="Status">
              <select name="status" defaultValue={task?.status || "Backlog"}>
                <Options values={stages} />
              </select>
            </Field>
          )}
          {!restricted && (
            <Field label="Due date">
              <input
                name="due_date"
                type="date"
                min={selectedProject?.start_date || undefined}
                defaultValue={task?.due_date || ""}
              />
            </Field>
          )}
          <Field label="Estimated hours">
            <input
              name="effort"
              type="number"
              min="0"
              max="10000"
              defaultValue={task?.effort ?? ""}
            />
          </Field>
          {!developer && (
            <Boundary resource={loadingPeople}>
              {(people) => (
                <Field label="Assignee">
                  <select
                    key={projectId}
                    name="assignee_id"
                    defaultValue={task?.assignee_id || ""}
                  >
                    <option value="">Unassigned</option>
                    {people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </Boundary>
          )}
        </div>
        {!restricted && !!labels.length && (
          <fieldset className="issue-label-picker">
            <legend>Labels</legend>
            {labels.map((label) => (
              <label key={label.id}>
                <input
                  name="label_ids"
                  type="checkbox"
                  value={label.id}
                  defaultChecked={task?.label_ids?.includes(label.id)}
                />{" "}
                {label.name}
              </label>
            ))}
          </fieldset>
        )}
        <FormError error={action.error} />
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={
              action.pending ||
              !projectId ||
              (!developer && (loadingPeople.loading || !!loadingPeople.error))
            }
          >
            {action.pending
              ? "Saving…"
              : task
                ? "Save changes"
                : bug
                  ? "Report bug"
                  : "Create issue"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function LabelForm({ workspace, onClose, onSaved }) {
  const action = useAction(onSaved);
  return (
    <Modal title="New issue label" onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          const name = new FormData(event.currentTarget).get("name");
          action.run(() =>
            api.post(
              "/labels",
              { name },
              { params: { workspace_id: workspace.id } },
            ),
          );
        }}
      >
        <Field label="Label name">
          <input name="name" required maxLength={40} />
        </Field>
        <FormError error={action.error} />
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={action.pending}>
            Create label
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PersonalOverview({ workspace }) {
  const report = useResource(
    () =>
      api
        .get("/analytics", {
          params: { workspace_id: workspace.id, mine: true },
        })
        .then(({ data }) => data),
    [workspace.id],
  );
  return (
    <Boundary resource={report}>
      {(metrics) => (
        <>
          <div className="personal-stats">
            <div>
              <span>Assigned</span>
              <strong>{metrics.total}</strong>
            </div>
            <div>
              <span>In progress</span>
              <strong>{metrics.status["In Progress"] ?? 0}</strong>
            </div>
            <div>
              <span>Completed</span>
              <strong>{metrics.completed}</strong>
            </div>
            <div>
              <span>Overdue</span>
              <strong>{metrics.overdue}</strong>
            </div>
          </div>
          <div className="personal-lists">
            <section>
              <h3>Upcoming deadlines</h3>
              {metrics.upcoming_tasks.length ? (
                <ul>
                  {metrics.upcoming_tasks.map((row) => (
                    <li key={row.id}>
                      <Link to={issueUrl(workspace, row)}>{row.title}</Link>
                      <span className="muted">{dateLabel(row.due_date)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No upcoming deadlines.</p>
              )}
            </section>
            <section>
              <h3>Overdue issues</h3>
              {metrics.overdue_tasks.length ? (
                <ul>
                  {metrics.overdue_tasks.map((row) => (
                    <li key={row.id}>
                      <Link to={issueUrl(workspace, row)}>{row.title}</Link>
                      <span className="muted">{dateLabel(row.due_date)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No overdue issues.</p>
              )}
            </section>
            <section>
              <h3>Recent activity</h3>
              {metrics.recent_activity.length ? (
                <ul>
                  {metrics.recent_activity.map((row) => (
                    <li key={row.id}>
                      <Link to={issueUrl(workspace, { id: row.task_id })}>
                        {row.actor} · {row.event}
                      </Link>
                      <span className="muted">{dateLabel(row.created_at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No issue activity yet.</p>
              )}
            </section>
          </div>
        </>
      )}
    </Boundary>
  );
}

export function Issues({
  workspace,
  project = null,
  mode = "list",
  compact = false,
  onIssuesChanged,
}) {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const navigate = useNavigate();
  const toast = useToast();
  const board = mode === "board";
  const mine = mode === "mine";
  const projects = useResource(
    () =>
      project
        ? [project]
        : api
            .get("/projects", { params: { workspace_id: workspace.id } })
            .then(({ data }) => data),
    [workspace.id, project?.id],
  );
  const labels = useResource(
    () =>
      api
        .get("/labels", { params: { workspace_id: workspace.id } })
        .then(({ data }) => data),
    [workspace.id],
  );
  const params = {
    workspace_id: workspace.id,
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    ...(project && { project_id: project.id }),
    ...(mine && { mine: true }),
    page,
    limit: board ? 200 : 25,
  };
  const resource = useResource(
    () => listIssues(params, board),
    [workspace.id, project?.id, mode, filters, page],
  );
  const eligible = (projects.data || []).filter(
    (item) => item.status !== "Archived",
  );
  const title = board ? "Kanban board" : mine ? "My tasks" : "Issues";
  const developer = workspace.role === "developer";

  return (
    <section className="issues-view">
      <header
        className={compact ? "section-header page-header" : "page-header"}
      >
        <div>
          {board && !compact && (
            <Link className="muted" to={projectUrl(workspace, project)}>
              {project.name}
            </Link>
          )}
          {compact ? <h2>{title}</h2> : <h1>{title}</h1>}
        </div>
        <div className="actions">
          {!developer && (
            <button type="button" onClick={() => setDialog("label")}>
              New label
            </button>
          )}
          {!!eligible.length && (
            <button
              type="button"
              className="primary"
              onClick={() => setDialog("task")}
            >
              <Plus size={16} /> {developer ? "Report bug" : "New issue"}
            </button>
          )}
        </div>
      </header>
      {mine && <PersonalOverview workspace={workspace} />}
      {projects.error && (
        <div className="actions" role="alert">
          <span>{describe(projects.error)}</span>
          <button type="button" onClick={projects.reload}>
            Reload projects
          </button>
        </div>
      )}
      {labels.error && (
        <div className="actions" role="alert">
          <span>{describe(labels.error)}</span>
          <button type="button" onClick={labels.reload}>
            Reload labels
          </button>
        </div>
      )}
      <TaskFilters
        board={board}
        filters={filters}
        labels={labels.data || []}
        projects={project ? [] : projects.data || []}
        onChange={(name, value) => {
          setFilters((old) => ({ ...old, [name]: value }));
          setPage(1);
        }}
      />
      <Boundary resource={resource}>
        {(data) =>
          board ? (
            <Kanban
              items={data.items}
              workspace={workspace}
              project={project}
              onIssuesChanged={onIssuesChanged}
            />
          ) : (
            <IssueTable data={data} workspace={workspace} onPage={setPage} />
          )
        }
      </Boundary>
      {dialog === "task" && (
        <IssueForm
          workspace={workspace}
          project={project}
          projects={eligible}
          labels={labels.data || []}
          onClose={() => setDialog(null)}
          onSaved={(created) => {
            setDialog(null);
            toast(developer ? "Bug reported." : "Issue created.");
            onIssuesChanged?.();
            if (mine) {
              navigate(issueUrl(workspace, created));
            } else {
              setPage(1);
              resource.reload();
            }
          }}
        />
      )}
      {dialog === "label" && (
        <LabelForm
          workspace={workspace}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            labels.reload();
            toast("Label created.");
          }}
        />
      )}
    </section>
  );
}

function issueTimestamp(value) {
  if (!value) return "—";
  const input =
    value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value) ? value : value + "Z";
  return new Date(input).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function Comment({ row, editable, refresh }) {
  const [mode, setMode] = useState(null);
  const toast = useToast();
  const action = useAction(() => {
    toast(mode === "delete" ? "Comment deleted." : "Comment updated.");
    setMode(null);
    refresh();
  });
  return (
    <article className="comment">
      <Avatar name={row.author} />
      <div className="comment-content">
        <div className="comment-header">
          <strong>{row.author}</strong>
          <time dateTime={row.created_at} className="muted">
            {issueTimestamp(row.created_at)}
          </time>
        </div>
        {mode === "edit" ? (
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              const body = new FormData(event.currentTarget).get("body");
              action.run(() => api.patch(`/comments/${row.id}`, { body }));
            }}
          >
            <Field label="Edit comment">
              <textarea
                name="body"
                defaultValue={row.body}
                required
                maxLength={5000}
                rows={3}
              />
            </Field>
            <FormError error={action.error} />
            <div className="actions">
              <button type="button" onClick={() => setMode(null)}>
                Cancel
              </button>
              <button className="primary" disabled={action.pending}>
                Save comment
              </button>
            </div>
          </form>
        ) : (
          <p className="issue-text">{row.body}</p>
        )}
        {editable && !mode && (
          <div className="actions">
            <button type="button" onClick={() => setMode("edit")}>
              Edit
            </button>
            <button type="button" onClick={() => setMode("delete")}>
              Delete
            </button>
          </div>
        )}
      </div>
      {mode === "delete" && (
        <Modal title="Delete comment?" onClose={() => setMode(null)}>
          <p>This removes the comment from the issue.</p>
          <FormError error={action.error} />
          <div className="actions">
            <button type="button" onClick={() => setMode(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="danger"
              disabled={action.pending}
              onClick={() =>
                action.run(() => api.delete(`/comments/${row.id}`))
              }
            >
              Delete comment
            </button>
          </div>
        </Modal>
      )}
    </article>
  );
}

function Collaboration({ task, workspace, project }) {
  const userId = useSelector((state) => state.session.user?.id);
  const toast = useToast();
  const [comment, setComment] = useState("");
  const comments = useResource(
    () => api.get(`/tasks/${task.id}/comments`).then(({ data }) => data),
    [task.id],
  );
  const activity = useResource(
    () => api.get(`/tasks/${task.id}/activity`).then(({ data }) => data),
    [task.id, task.updated_at],
  );
  const writable = project.status !== "Archived";
  function refresh() {
    comments.reload();
    activity.reload();
  }
  const post = useAction(() => {
    setComment("");
    refresh();
    toast("Comment added.");
  });

  return (
    <>
      <section className="issue-panel">
        <h2>
          <MessageSquare size={18} aria-hidden="true" /> Comments
        </h2>
        <Boundary resource={comments}>
          {(rows) =>
            rows.length ? (
              rows.map((row) => (
                <Comment
                  key={row.id}
                  row={row}
                  editable={
                    writable &&
                    (row.author_id === userId || workspace.role === "admin")
                  }
                  refresh={refresh}
                />
              ))
            ) : (
              <p className="muted">No comments yet.</p>
            )
          }
        </Boundary>
        {writable && (
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              post.run(() =>
                api.post(`/tasks/${task.id}/comments`, { body: comment }),
              );
            }}
          >
            <Field label="Add a comment">
              <textarea
                value={comment}
                aria-describedby="mention-help"
                onChange={(event) => setComment(event.target.value)}
                maxLength={5000}
                rows={3}
                required
              />
            </Field>
            <p className="muted" id="mention-help">
              Use @ followed by a teammate’s email to mention them.
            </p>
            <FormError error={post.error} />
            <div className="actions">
              <button
                className="primary"
                disabled={post.pending || !comment.trim()}
              >
                Post comment
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="issue-panel">
        <h2>Activity</h2>
        <Boundary resource={activity}>
          {(rows) =>
            rows.length ? (
              <ol className="activity-list">
                {rows.map((row) => (
                  <li key={row.id}>
                    <Avatar name={row.actor} />
                    <div>
                      <div>
                        <strong>{row.actor}</strong>{" "}
                        <span className="muted">
                          {row.event.replaceAll("_", " ")}
                        </span>
                      </div>
                      {(row.previous || row.current) && (
                        <p className="issue-text">
                          {row.previous && (
                            <>
                              <del>{row.previous}</del>{" "}
                            </>
                          )}
                          {row.current}
                        </p>
                      )}
                      <time className="muted" dateTime={row.created_at}>
                        {issueTimestamp(row.created_at)}
                      </time>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">No activity yet.</p>
            )
          }
        </Boundary>
      </section>
    </>
  );
}

function TaskBody({ task, project, workspace, resource }) {
  const userId = useSelector((state) => state.session.user?.id);
  const navigate = useNavigate();
  const toast = useToast();
  const [dialog, setDialog] = useState(null);
  const manager = workspace.role !== "developer";
  const active = project.status !== "Archived";
  const mayEdit = active && (manager || task.assignee_id === userId);
  const people = useResource(
    () =>
      api.get(`/workspaces/${workspace.id}/members`).then(({ data }) => data),
    [workspace.id],
  );
  const labels = useResource(
    () =>
      mayEdit
        ? api
            .get("/labels", { params: { workspace_id: workspace.id } })
            .then(({ data }) => data)
        : [],
    [workspace.id, mayEdit],
  );
  const removal = useAction(() => {
    toast("Issue deleted.");
    navigate(projectUrl(workspace, project), { replace: true });
  });

  return (
    <>
      <header className="page-header">
        <div>
          <nav className="issue-crumbs" aria-label="Issue location">
            <Link to={projectUrl(workspace, project)}>{project.name}</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="issue-id">{task.issue_id}</span>
          </nav>
          <h1>{task.title}</h1>
        </div>
        <div className="actions">
          <Link
            className="button"
            to={projectUrl(workspace, project) + "/board"}
          >
            View board
          </Link>
          {mayEdit && (
            <button type="button" onClick={() => setDialog("edit")}>
              Edit issue
            </button>
          )}
          {active && manager && (
            <button
              type="button"
              className="danger"
              onClick={() => setDialog("delete")}
            >
              Delete issue
            </button>
          )}
        </div>
      </header>
      <div className="issue-details-grid">
        <div className="issue-details-main">
          <section className="issue-panel">
            <h2>Description</h2>
            <p className="issue-text">
              {task.description || "No description provided."}
            </p>
          </section>
          <Collaboration task={task} workspace={workspace} project={project} />
        </div>
        <aside className="issue-panel">
          <h2>Issue details</h2>
          <dl className="detail-list">
            <dt>Status</dt>
            <dd>
              <Badge value={task.status} />
            </dd>
            <dt>Priority</dt>
            <dd>
              <Badge value={task.priority} />
            </dd>
            <dt>Type</dt>
            <dd className="issue-person">
              <IssueIcon type={task.type} />
              {task.type}
            </dd>
            <dt>Assignee</dt>
            <dd className="issue-person">
              {task.assignee && <Avatar name={task.assignee} />}
              {task.assignee || "Unassigned"}
            </dd>
            <dt>Reporter</dt>
            <dd>
              {people.data?.find((person) => person.id === task.reporter_id)
                ?.name || `User #${task.reporter_id}`}
            </dd>
            <dt>Due date</dt>
            <dd>{dateLabel(task.due_date)}</dd>
            <dt>Effort</dt>
            <dd>{task.effort == null ? "—" : `${task.effort} h`}</dd>
            <dt>Created</dt>
            <dd>{dateLabel(task.created_at)}</dd>
            <dt>Updated</dt>
            <dd>{dateLabel(task.updated_at)}</dd>
            <dt>Completed</dt>
            <dd>{dateLabel(task.completed_at)}</dd>
            <dt>Labels</dt>
            <dd className="issue-labels">
              {task.labels.length
                ? task.labels.map((label) => (
                    <Badge value={label} key={label} />
                  ))
                : "—"}
            </dd>
          </dl>
        </aside>
      </div>
      {dialog === "edit" && (
        <IssueForm
          workspace={workspace}
          project={project}
          projects={[]}
          labels={labels.data || []}
          task={task}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            resource.reload();
            toast("Issue updated.");
          }}
        />
      )}
      {dialog === "delete" && (
        <Modal
          title={`Delete ${task.issue_id}?`}
          onClose={() => setDialog(null)}
        >
          <p>
            This permanently deletes the issue, its comments, and its activity.
          </p>
          <FormError error={removal.error} />
          <div className="actions">
            <button type="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="danger"
              disabled={removal.pending}
              onClick={() => removal.run(() => api.delete(`/tasks/${task.id}`))}
            >
              Delete permanently
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function TaskDetails({ workspace }) {
  const { tid } = useParams();
  const resource = useResource(async () => {
    const { data: task } = await api.get(`/tasks/${tid}`);
    const { data: project } = await api.get(`/projects/${task.project_id}`);
    if (project.workspace_id !== workspace.id) return null;
    return { task, project };
  }, [workspace.id, tid]);
  return (
    <Boundary resource={resource}>
      {(data) =>
        data ? (
          <TaskBody
            key={data.task.id}
            {...data}
            workspace={workspace}
            resource={resource}
          />
        ) : (
          <div className="empty error">
            <AlertCircle />
            <p>Issue unavailable in this workspace.</p>
            <Link className="button" to={`/w/${workspace.id}/projects`}>
              View projects
            </Link>
          </div>
        )
      }
    </Boundary>
  );
}
