import { describe, expect, it } from "vitest";
import { moveMember, rotaDueLabel, rotaFrequencyLabel } from "./rota";

describe("cleaning rota", () => {
  it("states when the area is due", () => {
    expect(rotaDueLabel("2026-12-25", "2026-12-25")).toBe("Bugün");
    expect(rotaDueLabel("2026-12-26", "2026-12-25")).toBe("Yarın");
    expect(rotaDueLabel("2026-12-28", "2026-12-25")).toBe("28 Aralık, 3 gün sonra");
    expect(rotaDueLabel("2027-01-01", "2026-12-25")).toBe("1 Ocak 2027, 7 gün sonra");
    expect(rotaDueLabel("2026-12-20", "2026-12-25")).toBe("Zamanı geldi (20 Aralık)");
  });

  it("words the frequency", () => {
    expect(rotaFrequencyLabel(1)).toBe("Her gün");
    expect(rotaFrequencyLabel(7)).toBe("7 günde bir");
  });

  it("moves a member without losing anyone", () => {
    expect(moveMember(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moveMember(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(moveMember(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveMember(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });
});
