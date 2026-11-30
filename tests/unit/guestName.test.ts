import { describe, expect, it } from "vitest";
import { guestNameMissing, parseRequireGuestName } from "@/lib/guestName";

describe("parseRequireGuestName", () => {
  it("is off unless set to true or 1", () => {
    expect(parseRequireGuestName(undefined)).toBe(false);
    expect(parseRequireGuestName("")).toBe(false);
    expect(parseRequireGuestName("false")).toBe(false);
    expect(parseRequireGuestName("no")).toBe(false);
    expect(parseRequireGuestName("yes")).toBe(true);
    expect(parseRequireGuestName("true")).toBe(true);
    expect(parseRequireGuestName(" TRUE ")).toBe(true);
    expect(parseRequireGuestName("1")).toBe(true);
  });
});

describe("guestNameMissing", () => {
  it("never blocks when the switch is off", () => {
    expect(guestNameMissing(false, null)).toBe(false);
    expect(guestNameMissing(false, "")).toBe(false);
  });
  it("blocks a guest without a name when the switch is on", () => {
    expect(guestNameMissing(true, null)).toBe(true);
    expect(guestNameMissing(true, undefined)).toBe(true);
    expect(guestNameMissing(true, "  ")).toBe(true);
    expect(guestNameMissing(true, "Sam")).toBe(false);
  });
});
