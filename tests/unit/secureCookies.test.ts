import { describe, expect, it } from "vitest";
import { defaultSecureCookies } from "@/lib/secureCookies";

describe("defaultSecureCookies", () => {
  it("is off for an http PUBLIC_URL, even in production", () => {
    expect(defaultSecureCookies({ PUBLIC_URL: "http://192.168.1.20:3000", NODE_ENV: "production" })).toBe(false);
    expect(defaultSecureCookies({ PUBLIC_URL: " HTTP://mac.local:3000/ ", NODE_ENV: "production" })).toBe(false);
  });

  it("keeps the upstream default for an https PUBLIC_URL", () => {
    expect(defaultSecureCookies({ PUBLIC_URL: "https://photos.example.com", NODE_ENV: "production" })).toBe(true);
    expect(defaultSecureCookies({ PUBLIC_URL: "https://photos.example.com", NODE_ENV: "development" })).toBe(false);
  });

  it("keeps the upstream default when PUBLIC_URL is unset or empty", () => {
    expect(defaultSecureCookies({ NODE_ENV: "production" })).toBe(true);
    expect(defaultSecureCookies({ PUBLIC_URL: "", NODE_ENV: "production" })).toBe(true);
    expect(defaultSecureCookies({ NODE_ENV: "development" })).toBe(false);
    expect(defaultSecureCookies({})).toBe(false);
  });
});
