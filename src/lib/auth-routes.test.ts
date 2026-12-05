import { describe, expect, it } from "vitest";
import { getAuthNotice, matchesRoute, safeNextPath } from "@/lib/auth-routes";

describe("safeNextPath", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeNextPath("/finances")).toBe("/finances");
    expect(safeNextPath("/learning?tab=paths")).toBe("/learning?tab=paths");
  });

  it("rejects other sites and protocol-relative paths", () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", ""]) {
      expect(safeNextPath(next)).toBe("/");
    }
  });

  it("rejects non-strings", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(["/a", "/b"])).toBe("/");
    expect(safeNextPath(undefined, "")).toBe("");
  });

  it("won't send a signed-in person back to a guest page", () => {
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath("/signup?x=1")).toBe("/");
    expect(safeNextPath("/forgot-password")).toBe("/");
  });

  it("allows the reset page", () => {
    expect(safeNextPath("/reset-password")).toBe("/reset-password");
  });
});

describe("matchesRoute", () => {
  it("matches a route and its children, not lookalikes", () => {
    expect(matchesRoute("/login", ["/login"])).toBe(true);
    expect(matchesRoute("/login/extra", ["/login"])).toBe(true);
    expect(matchesRoute("/loginx", ["/login"])).toBe(false);
  });
});

describe("getAuthNotice", () => {
  it("returns known notices only", () => {
    expect(getAuthNotice("password_updated")?.kind).toBe("success");
    expect(getAuthNotice("link_invalid")?.kind).toBe("error");
    expect(getAuthNotice("<script>")).toBeNull();
    expect(getAuthNotice("toString")).toBeNull();
    expect(getAuthNotice(undefined)).toBeNull();
  });
});
