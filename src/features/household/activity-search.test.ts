import { expect, it } from "vitest";
import { matchesSearch } from "./activity-search";

it.each([
  ["Isıtıcı", "ısıtıcı"], ["Isıtıcı", "ISITICI"], ["Isıtıcı", "isitici"],
  ["İNTERNET", "internet"], ["internet", "İNTERNET"], ["internet", "INTERNET"], ["İnternet", "ınternet"],
  ["Şişe suyu", "sise"], ["Çöp poşeti", "COP POSETI"], ["Kâğıt havlu", "kağıt"],
  ["Haftalık market alışverişi", "market haftalık"], ["Elektrik", "  elek "], ["Elektrik", ""],
])("finds %s with %s", (text, search) => expect(matchesSearch(text, search)).toBe(true));

it.each([["Elektrik", "su"], ["Haftalık market", "market aylık"]])("does not find %s with %s", (text, search) =>
  expect(matchesSearch(text, search)).toBe(false));
