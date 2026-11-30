import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { api } from "../api/client";
import { ToastProvider } from "../components/ui";
import { Issues } from "../pages/Issues";
import { setUser, store } from "../store";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const workspace = { id: 4, name: "Product Engineering", role: "admin" };
const project = {
  id: 12,
  workspace_id: workspace.id,
  name: "Checkout",
  status: "Active",
};
const member = { id: 8, name: "Emery Chen", role: "developer" };

function issue(id, title, status = "Backlog") {
  return {
    id,
    issue_id: "TF-" + (id + 100),
    title,
    project_id: project.id,
    description: "",
    status,
    priority: "High",
    type: "Task",
    assignee: member.name,
    assignee_id: member.id,
    due_date: "2026-12-07",
    label_ids: [],
    labels: [],
  };
}

function payload(rows, params = {}) {
  return {
    items: rows,
    total: rows.length,
    page: params.page ?? 1,
    limit: params.limit ?? 25,
  };
}

function renderIssues(
  mode = "list",
  activeProject = project,
  activeWorkspace = workspace,
) {
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <ToastProvider>
          <Issues
            workspace={activeWorkspace}
            project={activeProject}
            mode={mode}
          />
        </ToastProvider>
      </MemoryRouter>
    </Provider>,
  );
}

let issues;
let fetchIssues;
const originalShowModal = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  "showModal",
);

beforeAll(() => {
  if (!originalShowModal) {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value() {
        this.open = true;
      },
    });
  }
});

afterAll(() => {
  if (!originalShowModal) delete HTMLDialogElement.prototype.showModal;
});

beforeEach(() => {
  vi.resetAllMocks();
  store.dispatch(setUser({ id: 1, name: "Sam Rivera" }));
  issues = [
    issue(1, "Retry failed payment"),
    issue(2, "Add checkout keyboard shortcuts", "To Do"),
  ];
  fetchIssues = vi.fn(async (params) => {
    const rows = params?.status
      ? issues.filter((row) => row.status === params.status)
      : issues;
    return { data: payload(rows, params) };
  });
  api.get.mockImplementation(async (url, { params } = {}) => {
    if (url === "/tasks") return fetchIssues(params);
    if (url === "/labels") return { data: [] };
    if (url === "/projects") return { data: [project] };
    if (url === "/projects/12/members") return { data: [member.id] };
    if (url === "/workspaces/4/members") return { data: [member] };
    throw new Error("Unexpected GET " + url);
  });
});

afterEach(cleanup);

describe("Issues", () => {
  it("shows loading and empty states as an issue request completes", async () => {
    let resolveIssues;
    fetchIssues.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveIssues = resolve;
        }),
    );
    renderIssues();
    expect(
      screen.getAllByRole("status", { name: "Loading" }).length,
    ).toBeGreaterThan(0);

    await waitFor(() => expect(resolveIssues).toBeTypeOf("function"));
    await act(async () => {
      resolveIssues({ data: payload([]) });
    });

    expect(screen.getByText(/no (matching )?issues/i)).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Loading" })).toBeNull();
  });

  it("recovers from an issue request error when retried", async () => {
    fetchIssues.mockRejectedValueOnce({
      response: { data: { detail: "The issue list is unavailable." } },
    });
    renderIssues();

    expect(
      await screen.findByText("The issue list is unavailable."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Retry failed payment")).toBeTruthy();
  });

  it("requests filtered issues from the API and renders the matching rows", async () => {
    renderIssues();
    expect(await screen.findByText("Retry failed payment")).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox", { name: /status/i }), {
      target: { value: "To Do" },
    });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        "/tasks",
        expect.objectContaining({
          params: expect.objectContaining({
            workspace_id: 4,
            project_id: 12,
            status: "To Do",
            page: 1,
          }),
        }),
      );
      expect(screen.queryByText("Retry failed payment")).toBeNull();
      expect(screen.getByText("Add checkout keyboard shortcuts")).toBeTruthy();
    });
  });

  it("creates an issue through the project API and refreshes the list", async () => {
    api.post.mockImplementation(async (_path, data) => {
      const created = issue(3, data.title, data.status);
      issues.push(created);
      return { data: created };
    });
    renderIssues();
    await screen.findByText("Retry failed payment");

    fireEvent.click(screen.getByRole("button", { name: /new issue/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(await within(dialog).findByLabelText("Title"), {
      target: { value: "Document retry policy" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /create issue/i }),
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/projects/12/tasks",
        expect.objectContaining({
          title: "Document retry policy",
        }),
      ),
    );
    expect(await screen.findByText("Document retry policy")).toBeTruthy();
  });

  it("persists a Kanban move through the keyboard-accessible status control", async () => {
    api.patch.mockImplementation(async (_path, { status }) => {
      issues[0] = { ...issues[0], status };
      return { data: issues[0] };
    });
    renderIssues("board");

    const controlName = "Move TF-101 to status";
    fireEvent.change(await screen.findByLabelText(controlName), {
      target: { value: "In Progress" },
    });

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/tasks/1", {
        status: "In Progress",
        before_id: null,
      });
      expect(screen.getByLabelText(controlName).value).toBe("In Progress");
    });
  });

  it("gives developers a move control for assigned issues only", async () => {
    store.dispatch(setUser({ id: member.id, name: member.name }));
    issues[1] = {
      ...issues[1],
      reporter_id: member.id,
      assignee_id: null,
      assignee: null,
    };
    renderIssues("board", project, { ...workspace, role: "developer" });

    expect(
      (await screen.findByLabelText("Move TF-101 to status")).disabled,
    ).toBe(false);
    expect(screen.getByText("Add checkout keyboard shortcuts")).toBeTruthy();
    const unassignedControl = screen.queryByLabelText("Move TF-102 to status");
    expect(Boolean(unassignedControl && !unassignedControl.disabled)).toBe(
      false,
    );
  });

  it("rolls back an optimistic Kanban move if the API rejects it", async () => {
    let rejectMove;
    api.patch.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectMove = reject;
        }),
    );
    renderIssues("board");

    const controlName = "Move TF-101 to status";
    fireEvent.change(await screen.findByLabelText(controlName), {
      target: { value: "In Review" },
    });

    expect(screen.getByLabelText(controlName).value).toBe("In Review");
    await act(async () => {
      rejectMove({ response: { data: { detail: "This issue is locked." } } });
    });
    expect(screen.getByLabelText(controlName).value).toBe("Backlog");
    expect(screen.getByRole("alert").textContent).toContain(
      "This issue is locked.",
    );
  });
});
