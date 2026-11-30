import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "@/lib/client/copy";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A minimal document: enough for the textarea fallback, no browser needed. */
function fakeDocument(copyResult: boolean) {
  const area = { value: "", style: { cssText: "" }, setAttribute: vi.fn(), focus: vi.fn(), select: vi.fn(), setSelectionRange: vi.fn() };
  const doc = {
    createElement: vi.fn(() => area),
    body: { appendChild: vi.fn(), removeChild: vi.fn() },
    execCommand: vi.fn(() => copyResult),
  };
  return { area, doc };
}

describe("copyText", () => {
  it("uses the clipboard API on a secure page", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal("isSecureContext", true);
    expect(await copyText("hello")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
  });

  it("falls back to a hidden textarea and execCommand over plain HTTP", async () => {
    const { area, doc } = fakeDocument(true);
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("isSecureContext", false);
    vi.stubGlobal("document", doc);
    expect(await copyText("http://x/y")).toBe(true);
    expect(area.value).toBe("http://x/y");
    expect(doc.execCommand).toHaveBeenCalledWith("copy");
    expect(doc.body.removeChild).toHaveBeenCalledWith(area);
  });

  it("falls back when the clipboard API rejects, and reports failure honestly", async () => {
    const { doc } = fakeDocument(false);
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("document", doc);
    expect(await copyText("a")).toBe(false);
    expect(doc.execCommand).toHaveBeenCalled();
  });
});
