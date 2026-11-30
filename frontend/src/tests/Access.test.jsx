import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { api } from "../api/client";
import { setUser, store } from "../store";
import { Protected, SignIn } from "../pages/Access";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  store.dispatch(setUser(null));
});

function access(path = "/login") {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<SignIn />} />
          <Route path="/register" element={<SignIn registration />} />
          <Route
            path="/workspaces"
            element={
              <Protected>
                <h1>Workspace selection</h1>
              </Protected>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe("TeamFlow session screens", () => {
  it("posts credentials and enters a protected route after signing in", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({
      data: { access_token: "test-access", user: { id: 1, name: "Alex" } },
    });
    access();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "portfolio-pass" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Sign in" }).closest("form"),
    );
    await screen.findByRole("heading", { name: "Workspace selection" });
    expect(post).toHaveBeenCalledWith("/auth/login", {
      email: "alex@example.test",
      password: "portfolio-pass",
    });
  });

  it("shows the API message after a failed login", async () => {
    vi.spyOn(api, "post").mockRejectedValue({
      response: { data: { detail: "Invalid email or password." } },
    });
    access();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "incorrect-pass" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Sign in" }).closest("form"),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Invalid email or password.",
    );
  });

  it("redirects a signed-out visitor from a protected route", async () => {
    store.dispatch(setUser(null));
    access("/workspaces");
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Sign in to TeamFlow" }),
      ).toBeTruthy(),
    );
  });

  it("uses browser validation for required and malformed credentials", () => {
    access("/register");
    const form = screen
      .getByRole("button", { name: "Create account" })
      .closest("form");
    const email = screen.getByLabelText("Email address");
    expect(form.checkValidity()).toBe(false);
    fireEvent.change(email, { target: { value: "missing-domain" } });
    expect(email.validity.typeMismatch).toBe(true);
  });
});
