import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "../src/app/page";

describe("HomePage default auth view", () => {
  it("defaults to Sign in rather than Create your account when unauthenticated", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, message: "Authentication is required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      render(<HomePage />);
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
      expect(screen.getByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: /create your account/i })).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
