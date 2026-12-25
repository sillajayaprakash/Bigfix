import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateIssueModal } from "../src/app/create-issue-modal";

describe("CreateIssueModal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("closes on Escape when empty and submits issue creation", async () => {
    const onClose = vi.fn();
    const onCreated = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/members")) {
        return new Response(
          JSON.stringify({ success: true, message: "OK", data: { items: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/issues") && init?.method === "POST") {
        return new Response(
          JSON.stringify({ success: true, message: "Created", data: {} }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, message: "OK", data: {} }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <CreateIssueModal
        apiBaseUrl="http://127.0.0.1:4000"
        csrfToken="csrf-1"
        workspaceId="ws-1"
        projects={[{ id: "proj-1", key: "WEB", name: "Website", status: "ACTIVE" }]}
        onClose={onClose}
        onCreated={onCreated}
      />,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(
      screen.getByPlaceholderText("Short summary of the issue"),
      { target: { value: "Modal bug" } },
    );
    fireEvent.change(screen.getByRole("combobox", { name: /Category/i }), {
      target: { value: "AUTHENTICATION" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Issue" }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledTimes(1);
    });
  });
});
