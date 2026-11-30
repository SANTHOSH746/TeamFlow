import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  CircleDot,
  ClipboardList,
  Folders,
  Layers3,
  Plus,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import {
  Badge,
  Boundary,
  dateLabel,
  Empty,
  priorities,
  stages,
  useResource,
} from "../components/ui";

const stageColors = ["#b1bdc5", "#91a6af", "#56a897", "#369a85", "#167662"];
const priorityColors = ["#a4b7b0", "#65988b", "#ce9a53", "#c4635d"];
const metricCards = [
  ["Projects", "projects", Folders, (data) => data.active_projects + " active"],
  [
    "Open issues",
    "pending",
    ClipboardList,
    (data) => "Of " + data.total + " total issues",
  ],
  [
    "Completed",
    "completed",
    CheckCheck,
    (data) => data.completion + "% completion rate",
  ],
  [
    "Overdue",
    "overdue",
    AlertTriangle,
    (data) => data.critical + " critical issues",
  ],
];

function Metrics({ data }) {
  return (
    <div className="metric-grid">
      {metricCards.map(([name, key, Icon, caption]) => (
        <article className="panel metric" key={key}>
          <div className="metric-header">
            <span>{name}</span>
            <span className={"metric-icon metric-" + key}>
              <Icon size={17} />
            </span>
          </div>
          <strong>{data[key]}</strong>
          <span className="metric-caption">{caption(data)}</span>
        </article>
      ))}
    </div>
  );
}

function Chart({ data, type }) {
  const trend = type === "line";
  const axis = { fill: "var(--muted)", fontSize: 11 };
  const countAxis = (
    <YAxis
      width={22}
      tick={axis}
      allowDecimals={false}
      axisLine={false}
      tickLine={false}
    />
  );
  const shared = [
    <CartesianGrid
      key="grid"
      stroke="var(--border)"
      vertical={false}
      strokeDasharray="4 4"
    />,
    <XAxis
      key="x"
      dataKey="name"
      tick={axis}
      tickLine={false}
      axisLine={false}
      interval={0}
      minTickGap={0}
    />,
    <Tooltip
      key="tooltip"
      cursor={{ fill: "var(--hover)" }}
      contentStyle={{
        background: "var(--surface)",
        borderColor: "var(--border)",
        borderRadius: 8,
      }}
    />,
  ];
  if (!data.length) return <Empty>No data to chart yet.</Empty>;
  return (
    <div
      className="chart-area"
      aria-label={
        type === "line" ? "Seven-day completion trend" : "Issue distribution"
      }
    >
      <ResponsiveContainer
        width="100%"
        height={trend ? 218 : Math.max(185, data.length * 28 + 36)}
      >
        {trend ? (
          <LineChart
            accessibilityLayer
            data={data}
            margin={{ top: 10, right: 18, left: 0, bottom: 0 }}
          >
            {shared}
            {countAxis}
            <Line
              type="monotone"
              isAnimationActive={false}
              dataKey="value"
              name="Completed"
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
              strokeWidth={2.5}
              stroke="#248d75"
            />
          </LineChart>
        ) : (
          <BarChart
            accessibilityLayer
            layout="vertical"
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid
              stroke="var(--border)"
              horizontal={false}
              strokeDasharray="4 4"
            />
            <XAxis
              type="number"
              tick={axis}
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={104}
              tick={axis}
              axisLine={false}
              tickLine={false}
              tickFormatter={(name) =>
                name.length > 15 ? name.slice(0, 14) + "…" : name
              }
            />
            <Tooltip
              cursor={{ fill: "var(--hover)" }}
              contentStyle={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                borderRadius: 8,
              }}
            />
            <Bar
              dataKey="value"
              name="Issues"
              maxBarSize={18}
              fill="#278c78"
              radius={[0, 4, 4, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

function Distribution({ data, name, labels, colors }) {
  const total = Object.values(data).reduce((sum, value) => sum + value, 0);
  return (
    <article className="panel distribution">
      <div className="panel-heading">
        <div>
          <h2>{name}</h2>
          <p>
            {total} {total === 1 ? "issue" : "issues"} across all{" "}
            {name === "Issues by status" ? "stages" : "priorities"}
          </p>
        </div>
        <CircleDot size={18} />
      </div>
      <div className="distribution-bar" aria-hidden="true">
        {total > 0 && (
          <ResponsiveContainer width="100%" height={14}>
            <BarChart
              layout="vertical"
              data={[data]}
              margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
            >
              <XAxis type="number" hide domain={[0, total]} />
              <YAxis type="category" hide />
              {labels.map(
                (label, index) =>
                  data[label] > 0 && (
                    <Bar
                      key={label}
                      stackId="distribution"
                      dataKey={label}
                      barSize={14}
                      fill={colors[index]}
                      isAnimationActive={false}
                    />
                  ),
              )}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <ul className="distribution-legend">
        {labels.map((label, index) => (
          <li key={label}>
            <span
              className="legend-dot"
              style={{ background: colors[index] }}
            />
            <span>{label}</span>
            <strong>{data[label] || 0}</strong>
          </li>
        ))}
      </ul>
    </article>
  );
}

export function ProjectProgress({ projects, workspace }) {
  const base = "/w/" + workspace.id + "/projects";
  return (
    <article className="panel project-progress">
      <div className="panel-heading">
        <div>
          <h2>Project progress</h2>
          <p>Completion across your projects</p>
        </div>
        <Link to={base} className="text-link">
          View projects
        </Link>
      </div>
      {projects.length ? (
        <ul>
          {projects.slice(0, 5).map((project, index) => (
            <li key={project.id}>
              <span className={"project-icon project-color-" + (index % 3)}>
                <Layers3 size={18} />
              </span>
              <div className="project-progress-name">
                <Link to={base + "/" + project.id}>{project.name}</Link>
                <small>
                  {project.task_count}{" "}
                  {project.task_count === 1 ? "issue" : "issues"}
                </small>
              </div>
              <Badge value={project.status} />
              <div className="progress-summary">
                <progress
                  max="100"
                  value={project.progress}
                  aria-label={project.name + " completion"}
                />
                <span>{project.progress}%</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No projects yet.</Empty>
      )}
    </article>
  );
}

function TaskPreview({ title, tasks, workspace, dates = "due_date" }) {
  return (
    <article className="panel task-preview">
      <div className="panel-heading">
        <h2>{title}</h2>
        <CalendarDays size={18} />
      </div>
      {tasks.length ? (
        <ul>
          {tasks.map((task) => (
            <li key={task.id}>
              <Link to={"/w/" + workspace.id + "/tasks/" + task.id}>
                {task.title}
              </Link>
              <span>{dateLabel(task[dates])}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No issues to show.</Empty>
      )}
    </article>
  );
}

function RecentActivity({ activity, workspace }) {
  return (
    <article className="panel task-preview">
      <div className="panel-heading">
        <h2>Recent activity</h2>
        <Activity size={18} />
      </div>
      {activity.length ? (
        <ul>
          {activity.map((event) => (
            <li key={event.id}>
              <Link to={"/w/" + workspace.id + "/tasks/" + event.task_id}>
                {event.actor} · {event.event}
              </Link>
              <span>{dateLabel(event.created_at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No recent activity.</Empty>
      )}
    </article>
  );
}

export default function Overview({
  workspace,
  project,
  scope = "workspace",
  embedded = false,
}) {
  const workspaceId = workspace.id;
  const projectId = project?.id;
  const dashboard = scope === "workspace" && !embedded;
  const resource = useResource(async () => {
    const results = await Promise.all([
      api.get("/analytics", {
        params: {
          workspace_id: workspaceId,
          project_id: projectId,
          mine: scope === "personal",
        },
      }),
      dashboard
        ? api.get("/projects", { params: { workspace_id: workspaceId } })
        : null,
    ]);
    return {
      analytics: results[0].data,
      projects:
        results[1]?.data.filter((row) => row.status !== "Archived") || [],
    };
  }, [workspaceId, projectId, scope, dashboard]);
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const title = dashboard
    ? "Workspace overview"
    : scope === "personal"
      ? "My work overview"
      : "Analytics";
  return (
    <section>
      {!embedded && (
        <div className="page-header overview-header">
          <div>
            <div className="eyebrow">
              <CalendarDays size={14} />
              {today}
            </div>
            <h1>{title}</h1>
            <p>
              {dashboard
                ? "Track project progress, workloads, and upcoming deadlines."
                : "See how issues are distributed and completed over time."}
            </p>
          </div>
          {dashboard && workspace.role !== "developer" && (
            <Link
              to={"/w/" + workspaceId + "/projects?create=1"}
              className="button primary"
            >
              <Plus size={17} /> New project
            </Link>
          )}
        </div>
      )}
      <Boundary resource={resource}>
        {({ analytics: data, projects }) => (
          <>
            {scope !== "personal" ? (
              <Metrics data={data} />
            ) : (
              <div className="metric-grid">
                {[
                  ["Assigned", "total"],
                  ["In progress", "in-progress"],
                  ["Completed", "completed"],
                  ["Overdue", "overdue"],
                ].map(([label, key]) => (
                  <article className="panel metric" key={key}>
                    <div className="metric-header">{label}</div>
                    <strong>
                      {key === "in-progress"
                        ? data.status["In Progress"] || 0
                        : data[key]}
                    </strong>
                  </article>
                ))}
              </div>
            )}
            <div className="insights-grid">
              <article className="panel trend-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Completion trend</h2>
                    <p>Issues completed over the last seven days</p>
                  </div>
                  <ChartNoAxesCombined size={18} />
                </div>
                <Chart
                  type="line"
                  data={data.trend.map((item) => ({
                    ...item,
                    name: dateLabel(item.name),
                  }))}
                />
              </article>
              <Distribution
                data={data.status}
                labels={stages}
                colors={stageColors}
                name="Issues by status"
              />
            </div>
            {dashboard && (
              <ProjectProgress projects={projects} workspace={workspace} />
            )}
            {!dashboard && scope !== "personal" && (
              <div className="insights-grid">
                <article className="panel trend-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Team workload</h2>
                      <p>Open issues by assignee</p>
                    </div>
                    <ArrowDownUp size={18} />
                  </div>
                  <Chart
                    data={Object.entries(data.workload).map(
                      ([name, value]) => ({ name, value }),
                    )}
                  />
                </article>
                <Distribution
                  data={data.priority}
                  labels={priorities}
                  colors={priorityColors}
                  name="Issues by priority"
                />
              </div>
            )}
            <div className="insights-grid upcoming-grid">
              <TaskPreview
                title="Upcoming deadlines"
                tasks={data.upcoming_tasks}
                workspace={workspace}
              />
              <TaskPreview
                title="Overdue issues"
                tasks={data.overdue_tasks}
                workspace={workspace}
              />
              {!dashboard && (
                <TaskPreview
                  title="Recently completed"
                  dates="completed_at"
                  tasks={data.recently_completed}
                  workspace={workspace}
                />
              )}
              {!dashboard && (
                <RecentActivity
                  activity={data.recent_activity}
                  workspace={workspace}
                />
              )}
            </div>
          </>
        )}
      </Boundary>
    </section>
  );
}
