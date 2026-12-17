import { describe, expect, it } from "vitest";
import { isMusicSummary } from "@/server/providers/artist-enrich";

describe("isMusicSummary", () => {
  it("accepts musicians and bands", () => {
    expect(isMusicSummary({ type: "standard", description: "American rapper and record producer (born 2000)" })).toBe(true);
    expect(isMusicSummary({ type: "standard", description: "Jamaican singer (born 1996)" })).toBe(true);
    expect(isMusicSummary({ type: "standard", description: "British rock band" })).toBe(true);
    expect(isMusicSummary({ type: "standard", extract: "Calvin Harris is a Scottish DJ and record producer. He..." })).toBe(true);
  });

  it("rejects places and other pages that only share the name", () => {
    expect(isMusicSummary({ type: "standard", description: "City in Tanintharyi Region, Myanmar" })).toBe(false);
    expect(
      isMusicSummary({ type: "standard", extract: "Myeik is a rural city in Tanintharyi Region, Myanmar. As of 2010..." }),
    ).toBe(false);
    expect(isMusicSummary({ type: "disambiguation", description: "Topics referred to by the same term" })).toBe(false);
  });
});
