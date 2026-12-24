import { describe, expect, it } from "vitest";
import { householdErrorMessage } from "./errors";

describe("householdErrorMessage", () => {
  it("explains a plain Supabase error object", () => {
    expect(householdErrorMessage({ code: "P0001", message: "Too many active invites" }, "Olmadı")).toContain("En çok 10 davet");
    expect(householdErrorMessage({ code: "P0001", message: "Username is not valid" }, "Olmadı")).toContain("3 ile 20 karakter");
  });

  it("hides unknown database messages", () => {
    expect(householdErrorMessage({ code: "XX000", message: "internal relation 42" }, "Olmadı")).toBe("Olmadı");
    expect(householdErrorMessage(Object.assign(new Error("internal relation 42"), { code: "XX000" }), "Olmadı")).toBe("Olmadı");
  });

  it("keeps messages the app wrote and explains connection failures", () => {
    expect(householdErrorMessage(new Error("Ev oturumu sona erdi."), "Olmadı")).toBe("Ev oturumu sona erdi.");
    expect(householdErrorMessage(new TypeError("Failed to fetch"), "Olmadı")).toContain("Bağlantı kurulamadı");
    expect(householdErrorMessage(undefined, "Olmadı")).toBe("Olmadı");
  });
});
