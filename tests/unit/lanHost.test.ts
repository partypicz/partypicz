import { describe, expect, it } from "vitest";
import { isLocalNetworkHost } from "@/lib/lanHost";

describe("isLocalNetworkHost", () => {
  it("recognises loopback, private ranges and .local names, with or without a port", () => {
    for (const host of ["localhost:3000", "127.0.0.1", "10.0.0.5:3000", "192.168.1.20:3000", "172.16.0.1", "172.31.255.1", "169.254.1.1", "mac.local:3000"]) {
      expect(isLocalNetworkHost(host), host).toBe(true);
    }
  });

  it("treats public hosts and out-of-range lookalikes as not local", () => {
    for (const host of ["photos.example.com", "8.8.8.8:3000", "172.32.0.1", "172.15.0.1", "192.169.1.1", "11.0.0.1", "notlocal.com", "192.168.1.20.evil.com"]) {
      expect(isLocalNetworkHost(host), host).toBe(false);
    }
  });
});
