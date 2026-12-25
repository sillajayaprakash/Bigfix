import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InboxPanel } from "../src/app/inbox-panel";
import { MyIssuesPanel } from "../src/app/my-issues-panel";

describe("InboxPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders empty states when there are no notifications or invitations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/notifications")) {
          return new Response(
            JSON.stringify({
              success: true,
              message: "OK",
              data: { items: [], unreadCount: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ success: true, message: "OK", data: { items: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    render(
      <InboxPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        onMembershipChanged={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("No pending invitations")).toBeInTheDocument();
      expect(screen.getByText("No notifications yet")).toBeInTheDocument();
    });
  });

  it("marks a notification as read and updates unread count", async () => {
    const onUnreadCountChange = vi.fn();
    let read = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/workspaces/ws-1/notifications/n-1/read") && init?.method === "PATCH") {
          read = true;
          return new Response(
            JSON.stringify({ success: true, message: "Read", data: {} }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/notifications")) {
          return new Response(
            JSON.stringify({
              success: true,
              message: "OK",
              data: {
                items: [
                  {
                    id: "n-1",
                    workspaceId: "ws-1",
                    projectId: "proj-1",
                    issueId: "iss-1",
                    type: "MENTION",
                    actorName: "Elena",
                    issueKey: "WEB-1",
                    readAt: read ? "2026-12-25T00:00:00.000Z" : null,
                    createdAt: "2026-12-25T00:00:00.000Z",
                  },
                ],
                unreadCount: read ? 0 : 1,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ success: true, message: "OK", data: { items: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    render(
      <InboxPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        onMembershipChanged={vi.fn()}
        onUnreadCountChange={onUnreadCountChange}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Mark as read" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => {
      expect(onUnreadCountChange).toHaveBeenLastCalledWith(0);
    });
  });
});

describe("MyIssuesPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders summary cards and assigned issues", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: {
              items: [
                {
                  id: "iss-1",
                  projectId: "proj-1",
                  issueKey: "WEB-1",
                  title: "Fix sidebar",
                  status: "IN_PROGRESS",
                  priority: "HIGH",
                  assigneeName: "Dev User",
                },
                {
                  id: "iss-2",
                  projectId: "proj-1",
                  issueKey: "WEB-2",
                  title: "Add tests",
                  status: "DONE",
                  priority: "LOW",
                  assigneeName: "Dev User",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    render(
      <MyIssuesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        workspaceId="ws-1"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("WEB-1")).toBeInTheDocument();
      expect(screen.getByText("WEB-2")).toBeInTheDocument();
    });
    expect(screen.getByText("Total assigned")).toBeInTheDocument();
    expect(screen.getAllByText("In progress").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });
});
