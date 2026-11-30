import { describe, expect, it } from "vitest";
import { isIosDevice, voiceNoteUnavailable } from "@/lib/client/platform";

const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", platform: "iPhone", maxTouchPoints: 5 };
const IPAD_DESKTOP_UA = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", platform: "MacIntel", maxTouchPoints: 5 };
const MAC = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 };
const ANDROID = { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9)", platform: "Linux armv8l", maxTouchPoints: 5 };

describe("isIosDevice", () => {
  it("recognises iPhone, iPad and an iPad with a desktop user agent", () => {
    expect(isIosDevice(IPHONE)).toBe(true);
    expect(isIosDevice({ userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)" })).toBe(true);
    expect(isIosDevice(IPAD_DESKTOP_UA)).toBe(true);
  });
  it("does not match a Mac or an Android phone", () => {
    expect(isIosDevice(MAC)).toBe(false);
    expect(isIosDevice(ANDROID)).toBe(false);
    expect(isIosDevice({})).toBe(false);
  });
});

describe("voiceNoteUnavailable", () => {
  it("hides the voice note on iOS over plain HTTP only", () => {
    expect(voiceNoteUnavailable(IPHONE, false)).toBe(true);
    expect(voiceNoteUnavailable(IPAD_DESKTOP_UA, false)).toBe(true);
    expect(voiceNoteUnavailable(IPHONE, true)).toBe(false);
    expect(voiceNoteUnavailable(ANDROID, false)).toBe(false);
    expect(voiceNoteUnavailable(MAC, false)).toBe(false);
  });
});
