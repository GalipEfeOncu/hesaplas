import { describe, expect, it } from "vitest";
import { formatIban, parseIban } from "./iban";

// Published examples, not real accounts.
const IBAN = "TR330006100519786457841326";

describe("parseIban", () => {
  it("accepts a Turkish IBAN however it is spaced", () => {
    expect(parseIban(IBAN)).toBe(IBAN);
    expect(parseIban(" tr33 0006 1005 1978\u00a06457 8413 26 ")).toBe(IBAN);
    expect(parseIban("TR320010009999901234567890")).toBe("TR320010009999901234567890");
  });

  it.each([
    ["an empty value", ""],
    ["a wrong digit", "TR330006100519786457841327"],
    ["two swapped digits", "TR330006100519786457841362"],
    ["a missing digit", "TR33000610051978645784132"],
    ["an extra digit", "TR3300061005197864578413260"],
    ["a missing country code", "330006100519786457841326"],
    ["another country", "DE89370400440532013000"],
  ])("rejects %s", (_, value) => expect(parseIban(value)).toBeNull());
});

it("groups an IBAN by four for reading", () => {
  expect(formatIban(IBAN)).toBe("TR33 0006 1005 1978 6457 8413 26");
});
