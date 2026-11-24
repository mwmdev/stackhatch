import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Archivo: () => ({ variable: "font-display" }),
  Atkinson_Hyperlegible_Next: () => ({ variable: "font-body" }),
  IBM_Plex_Mono: () => ({ variable: "font-utility" }),
}));

import { metadata } from "./layout";

describe("RootLayout metadata", () => {
  it("shares a centred 2400x1260 image and names the author", () => {
    expect(metadata.openGraph).toMatchObject({
      images: [{ url: "/screenshots/stackhatch-share.png", width: 2400, height: 1260 }],
    });
    expect(metadata.authors).toEqual([{ name: "Michael Wassmer" }]);
  });

  it("describes the editable, local-first product contract", () => {
    expect(metadata.description).toContain("GitHub repositories, public or private,");
    expect(metadata.description).toContain("Markdown requirements");
    expect(metadata.description).toContain("editable architecture maps");
    expect(metadata.description).toContain("Local-first, accountless");
  });
});
