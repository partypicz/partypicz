import { describe, expect, it } from "vitest";
import { baseFromEventUrl, wallOpenHref } from "@/lib/wall-href";

describe("wallOpenHref", () => {
  it("uses the TV link when the event has one", () => {
    expect(wallOpenHref("http://host:3000", "ev1", "KEY")).toBe("http://host:3000/wall/KEY");
  });
  it("falls back to the signed-in preview without a TV link", () => {
    expect(wallOpenHref("http://host:3000", "ev1", null)).toBe("/admin/events/ev1/wall");
    expect(wallOpenHref("http://host:3000", "ev1", undefined)).toBe("/admin/events/ev1/wall");
  });
});

describe("baseFromEventUrl", () => {
  it("cuts the guest path off", () => {
    expect(baseFromEventUrl("http://host:3000/e/abc")).toBe("http://host:3000");
  });
});
