import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkspaceDashboard from "../src/app/workspace-dashboard";

const mockUser = {
  id: "user-1",
  name: "Dev User",
  email: "dev@example.com",
  emailVerifiedAt: "2026-12-24T00:00:00.000Z",
};

describe("WorkspaceDashboard (user with no workspaces)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("allows opening Invitations and Account settings when user has no workspaces", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/workspaces?")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Workspaces loaded.",
            data: {
              items: [],
              pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/invitations/inbox")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Inbox loaded.",
            data: {
              items: [
                {
                  id: "inv-1",
                  workspaceId: "ws-1",
                  workspaceName: "Acme Corp",
                  role: "DEVELOPER",
                  expiresAt: "2026-12-31T00:00:00.000Z",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, message: "OK", data: {} }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <WorkspaceDashboard
        user={mockUser}
        csrfToken="csrf-123"
        onLogout={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Create your first workspace")).toBeInTheDocument();
      expect(
        screen.getByLabelText("1 pending invitations"),
      ).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Invitations/i }));
    await waitFor(() => {
      expect(screen.getByText("Your Pending Invitations")).toBeInTheDocument();
      expect(screen.getByText("Acme Corp")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Account settings" }));
    expect(screen.getByText("Account Settings")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Profile" })).toBeInTheDocument();
  });

  it("accepts an invitation and reloads to show the new workspace", async () => {
    let accepted = false;
    const reloadMock = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, reload: reloadMock },
      writable: true,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/v1/workspaces?")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Workspaces loaded.",
            data: {
              items: accepted
                ? [
                    {
                      id: "ws-1",
                      name: "Acme Corp",
                      slug: "acme-corp",
                      ownerId: "owner-1",
                      role: "DEVELOPER",
                      createdAt: "2026-12-24T00:00:00.000Z",
                      updatedAt: "2026-12-24T00:00:00.000Z",
                    },
                  ]
                : [],
              pagination: {
                page: 1,
                limit: 100,
                totalItems: accepted ? 1 : 0,
                totalPages: accepted ? 1 : 0,
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/invitations/inbox")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Inbox loaded.",
            data: {
              items: accepted
                ? []
                : [
                    {
                      id: "inv-1",
                      workspaceId: "ws-1",
                      workspaceName: "Acme Corp",
                      role: "DEVELOPER",
                      expiresAt: "2026-12-31T00:00:00.000Z",
                    },
                  ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/invitations/inv-1/accept") && init?.method === "POST") {
        accepted = true;
        return new Response(
          JSON.stringify({ success: true, message: "Accepted.", data: {} }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, message: "OK", data: {} }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(
      <WorkspaceDashboard
        user={mockUser}
        csrfToken="csrf-123"
        onLogout={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Create your first workspace")).toBeInTheDocument();
      expect(
        screen.getByLabelText("1 pending invitations"),
      ).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Invitations/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => {
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });

    unmount();
    render(
      <WorkspaceDashboard
        user={mockUser}
        csrfToken="csrf-123"
        onLogout={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Acme Corp")).toBeInTheDocument();
    });
  });

  it("updates pending-invitation sidebar badge after declining an invitation", async () => {
    let declined = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/v1/workspaces?")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Workspaces loaded.",
            data: {
              items: [],
              pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/invitations/inbox")) {
        return new Response(
          JSON.stringify({
            success: true,
            message: "Inbox loaded.",
            data: {
              items: declined
                ? []
                : [
                    {
                      id: "inv-1",
                      workspaceId: "ws-1",
                      workspaceName: "Acme Corp",
                      role: "DEVELOPER",
                      expiresAt: "2026-12-31T00:00:00.000Z",
                    },
                  ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/invitations/inv-1/decline") && init?.method === "POST") {
        declined = true;
        return new Response(
          JSON.stringify({ success: true, message: "Declined.", data: {} }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, message: "OK", data: {} }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <WorkspaceDashboard
        user={mockUser}
        csrfToken="csrf-123"
        onLogout={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByLabelText("1 pending invitations"),
      ).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Invitations/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => {
      expect(
        screen.queryByLabelText(/pending invitations/i),
      ).not.toBeInTheDocument();
    });
  });

  it("opens profile card menu with Account settings and Sign out, and closes on Escape", async () => {
    const onLogout = vi.fn();
    render(
      <WorkspaceDashboard
        user={mockUser}
        csrfToken="csrf-123"
        onLogout={onLogout}
      />,
    );

    const profileBtn = await screen.findByRole("button", {
      name: /Dev User/i,
    });
    expect(profileBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(profileBtn);
    expect(profileBtn).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Account settings/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Sign out/i }),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("menu", { name: "Account menu" }),
    ).not.toBeInTheDocument();

    fireEvent.click(profileBtn);
    fireEvent.click(screen.getByRole("menuitem", { name: /Sign out/i }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
