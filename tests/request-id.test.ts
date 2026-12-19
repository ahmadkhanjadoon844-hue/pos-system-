import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequestId } from "@/lib/request-id";

describe("createRequestId", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("uses the native secure UUID implementation when available", () => {
    const randomUUID = vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
      "123e4567-e89b-42d3-a456-426614174000",
    );

    expect(createRequestId()).toBe("123e4567-e89b-42d3-a456-426614174000");
    expect(randomUUID).toHaveBeenCalledOnce();
  });

  it("generates a secure UUID v4 when randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (array: Uint8Array) => {
        array.fill(0);
        return array;
      },
    } as Crypto);

    expect(createRequestId()).toBe("00000000-0000-4000-8000-000000000000");
  });
});
