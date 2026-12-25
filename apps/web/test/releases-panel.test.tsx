import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReleasesPanel } from "../src/app/releases-panel";

describe("ReleasesPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders releases list, hides + New Release for viewers, and opens detail view", async () => {
    const release = {
      id: "rel-1",
      version: "v1.0.0",
      name: "Initial Release",
      notes: "First release",
      status: "DRAFT",
      releaseDate: null,
      lockVersion: 1,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/releases/rel-1")) {
          return new Response(
            JSON.stringify({
              success: true,
              message: "OK",
              data: {
                release,
                issues: [
                  {
                    id: "iss-1",
                    issueKey: "WEB-1",
                    title: "Fixed bug",
                    status: "DONE",
                    priority: "HIGH",
                  },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            message: "OK",
            data: { items: [release] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const { rerender } = render(
      <ReleasesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        canManageReleases={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("v1.0.0")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "+ New Release" }),
    ).not.toBeInTheDocument();

    rerender(
      <ReleasesPanel
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        canManageReleases={true}
      />,
    );
    expect(
      screen.getByRole("button", { name: "+ New Release" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("v1.0.0"));
    await waitFor(() => {
      expect(screen.getByText("Fixed Issues")).toBeInTheDocument();
      expect(screen.getByText(/WEB-1/)).toBeInTheDocument();
    });
  });
});
