import { describe, expect, it } from "vitest";
import { allowedDevOrigins } from "@/lib/devOrigins";

describe("allowedDevOrigins", () => {
  it("is empty when nothing is set", () => {
    expect(allowedDevOrigins({})).toEqual([]);
  });

  it("uses the host of PUBLIC_URL, without scheme or port", () => {
    expect(allowedDevOrigins({ PUBLIC_URL: "http://192.168.1.20:3000" })).toEqual(["192.168.1.20"]);
    expect(allowedDevOrigins({ PUBLIC_URL: "https://Photos.Example.com/" })).toEqual(["photos.example.com"]);
  });

  it("adds a comma-separated list, accepting hosts or full origins, and drops duplicates", () => {
    const env = { PUBLIC_URL: "http://192.168.1.20:3000", ALLOWED_DEV_ORIGINS: " mac.local, http://10.0.0.5:3000 ,192.168.1.20,*.lan" };
    expect(allowedDevOrigins(env)).toEqual(["192.168.1.20", "mac.local", "10.0.0.5", "*.lan"]);
  });

  it("ignores blank and unparseable entries", () => {
    expect(allowedDevOrigins({ PUBLIC_URL: "not a url", ALLOWED_DEV_ORIGINS: ",, ,http://" })).toEqual([]);
  });
});
