import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IssuesPanel } from "../src/app/issues-panel";

describe("IssuesPanel UI conformance", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders empty state with New issue button for writers and hides it for viewers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            message: "Issues loaded.",
            data: {
              items: [],
              pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const { rerender } = render(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("No issues yet")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "New issue" })).toBeInTheDocument();
    });

    rerender(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "New issue" })).not.toBeInTheDocument();
  });

  it("renders two-column Issue Detail with Properties sidebar", async () => {
    const issue = {
      id: "iss-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      issueKey: "WEB-1",
      title: "Fix login redirect",
      description: "Plain text body",
      type: "BUG",
      category: "AUTH_ACCESS",
      status: "IN_PROGRESS",
      priority: "HIGH",
      severity: "MAJOR",
      reporterId: "u-1",
      assigneeId: "u-2",
      labels: ["auth"],
      version: 1,
      archivedAt: null,
      createdAt: "2026-12-24T00:00:00.000Z",
      updatedAt: "2026-12-24T00:00:00.000Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/issues/iss-1")) {
          return new Response(
            JSON.stringify({
              success: true,
              message: "Issue loaded.",
              data: { issue, activities: [] },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: {
              items: [issue],
              pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    render(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/WEB-1/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/WEB-1/));

    await waitFor(() => {
      expect(
        screen.getByRole("complementary", { name: "Issue properties" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Plain text body")).toBeInTheDocument();
    });
  });

  it("renders Kanban columns with issue counts, card details, and empty column text", async () => {
    const issue = {
      id: "iss-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      issueKey: "WEB-1",
      title: "Fix login redirect",
      description: "Plain text body",
      type: "BUG",
      category: "AUTH_ACCESS",
      status: "OPEN",
      priority: "HIGH",
      severity: "MAJOR",
      reporterId: "u-1",
      assigneeId: null,
      labels: [],
      version: 1,
      archivedAt: null,
      createdAt: "2026-12-24T00:00:00.000Z",
      updatedAt: "2026-12-24T00:00:00.000Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: {
              items: [issue],
              pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    render(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/WEB-1/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: "Kanban" }));

    expect(screen.getByText("Open (1)")).toBeInTheDocument();
    expect(screen.getByText("In Progress (0)")).toBeInTheDocument();
    expect(screen.getAllByText("No issues").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("AUTH_ACCESS")).toBeInTheDocument();
  });

  it("shows keyword category suggestion without bypassing required manual choice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: {
              items: [],
              pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    render(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "New issue" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "New issue" }));
    fireEvent.change(
      screen.getByPlaceholderText("Short summary of the issue"),
      { target: { value: "Login token expires too fast" } },
    );

    expect(
      screen.getByText("Suggested by keyword rules: AUTHENTICATION"),
    ).toBeInTheDocument();
  });

  it("generates an editable reproduction steps draft without auto-saving", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/issues/repro-draft") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              success: true,
              message: "Reproduction draft generated.",
              data: {
                draft: "1. Open project WEB.\n2. Reproduce: Crash on save.",
                source: "rules",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: {
              items: [],
              pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    render(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "New issue" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "New issue" }));
    fireEvent.change(
      screen.getByPlaceholderText("Short summary of the issue"),
      { target: { value: "Crash on save" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Generate repro steps" }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Generated by free rules/),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByLabelText("Editable reproduction steps draft"),
    ).toHaveValue("1. Open project WEB.\n2. Reproduce: Crash on save.");
  });

  it("allows editing issue title and description with Generate repro steps and version check", async () => {
    const issue = {
      id: "iss-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      issueKey: "WEB-1",
      title: "Fix login redirect",
      description: "Plain text body",
      type: "BUG",
      category: "AUTH_ACCESS",
      status: "OPEN",
      priority: "HIGH",
      severity: "MAJOR",
      reporterId: "u-1",
      assigneeId: null,
      labels: [],
      version: 3,
      archivedAt: null,
      createdAt: "2026-12-24T00:00:00.000Z",
      updatedAt: "2026-12-24T00:00:00.000Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/issues/iss-1") && init?.method === "PATCH") {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Updated.",
            data: { issue: { ...issue, title: "Updated title", version: 4 } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/issues/iss-1")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: { issue, activities: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          message: "OK",
          data: {
            items: [issue],
            pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <IssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projectId="proj-1"
        projectKey="WEB"
        projectStatus="ACTIVE"
        canWrite={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/WEB-1/)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText(/WEB-1/));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Edit Issue" }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit Issue" }));
    fireEvent.change(screen.getByDisplayValue("Fix login redirect"), {
      target: { value: "Updated title" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/issues/iss-1"),
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            title: "Updated title",
            description: "Plain text body",
            expectedVersion: 3,
          }),
        }),
      );
    });
  });
});
