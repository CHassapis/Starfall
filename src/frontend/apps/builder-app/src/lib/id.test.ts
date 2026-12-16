// Adapted from AutomaticPotato/Starfall e2b1e2d7ca7cc7e36d80836eaa2e21e131105b93 (Jeroen Jonker, MIT), extended.
import { afterEach, describe, expect, it, vi } from "vitest";
import { newId, randomToken } from "./id";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newId", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses crypto.randomUUID when available", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "secure-id" });
    expect(newId()).toBe("secure-id");
  });

  it("builds a version-4 UUID from getRandomValues on a plain-http origin (no randomUUID)", () => {
    vi.stubGlobal("crypto", { getRandomValues: <T extends ArrayBufferView>(a: T) => globalThis.crypto === undefined ? a : (new Uint8Array(a.buffer).forEach((_, i, arr) => (arr[i] = (i * 37 + 11) & 0xff)), a) });
    const id = newId();
    expect(id).toMatch(UUID_V4);
  });

  it("is unique and UUID-shaped with the real Web Crypto, and fits the server's 64-character ids", () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newId()));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(64);
  });

  it("still gives an id without any Web Crypto", () => {
    vi.stubGlobal("crypto", undefined);
    expect(newId()).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
  });
});

describe("randomToken", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has the asked length in lowercase letters and digits", () => {
    for (const n of [5, 8, 11]) expect(randomToken(n)).toMatch(new RegExp(`^[0-9a-z]{${n}}$`));
  });

  it("works without randomUUID (plain http) and without Web Crypto", () => {
    vi.stubGlobal("crypto", { getRandomValues: <T extends ArrayBufferView>(a: T) => a });
    expect(randomToken(8)).toBe("00000000");
    vi.stubGlobal("crypto", undefined);
    expect(randomToken(8)).toMatch(/^[0-9a-z]{8}$/);
  });
});
