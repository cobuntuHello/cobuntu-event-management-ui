/**
 * The people filter engine: the rules behind the Attendees tab's Filter, Sort
 * and Group controls, as plain functions.
 */

import { describe, it, expect } from "vitest";
import {
  activeCount, answerColumns, answerValues, applyFilters, groupPeople, matches, NO_FILTERS, questionKey,
  questionsOf, sortPeople, type Filters, type FormAnswers, type Person,
} from "../components/peopleFilters/engine";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();

/* Two tickets, two forms: both ask "Dietary needs" under different field ids. */
const vipForm = (diet: string | null, extra: Record<string, unknown> = {}): FormAnswers => ({
  fields: [
    { id: "f-diet", type: "SELECT", label: "Dietary needs", options: [{ id: "o-veg", label: "Vegetarian" }, { id: "o-vgn", label: "Vegan" }, { id: "o-none", label: "None" }] },
    { id: "f-company", type: "TEXT", label: "Company" },
    { id: "f-sep", type: "SEPARATOR", label: "About you" },
    { id: "f-news", type: "CHECKBOX", label: "Newsletter" },
  ],
  answer: { "f-diet": diet, ...extra },
});
const ebForm = (diet: string): FormAnswers => ({
  fields: [{ id: "eb-diet", type: "SELECT", label: "Dietary needs ", options: [{ id: "x-veg", label: "Vegetarian" }, { id: "x-vgn", label: "Vegan" }] }],
  answer: { "eb-diet": diet },
});

function person(over: Partial<Person<string>> & { key: string }): Person<string> {
  return { name: over.key, option: null, how: "self", paid: null, at: null, answers: null, item: over.key, ...over };
}

const VIP = { id: "vip", name: "VIP" };
const EB = { id: "eb", name: "Early bird" };

const marta = person({ key: "marta", name: "Marta", option: VIP, how: "self", paid: { minor: 6000, currency: "EUR" }, at: daysAgo(2), answers: vipForm("o-veg", { "f-company": "Acme Lda", "f-news": true }) });
const tiago = person({ key: "tiago", name: "tiago", option: VIP, how: "gift", paid: null, at: daysAgo(12), answers: vipForm("o-vgn", { "f-company": "Northwind", "f-news": false }) });
const lucas = person({ key: "lucas", name: "Lucas", option: EB, how: "self", paid: { minor: 1500, currency: "EUR" }, at: daysAgo(40), answers: ebForm("x-veg") });
const rui = person({ key: "rui", name: "Rui", option: EB, how: "added", paid: { minor: 0, currency: "EUR" }, at: daysAgo(5), answers: ebForm("x-vgn") });
const nina = person({ key: "nina", name: "Nina", option: null, how: "self", paid: null, at: null, answers: null });
const ALL = [marta, tiago, lucas, rui, nina];

const keys = (list: Person<string>[]) => list.map((p) => p.key);
const f = (over: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...over });
const diet = (mode: "any" | "none", values: string[]) => ({ question: questionKey("Dietary needs"), label: "Dietary needs", mode, values, text: "" });

describe("questions", () => {
  it("folds case and spacing so two forms asking the same thing are one question", () => {
    expect(questionKey("  Dietary   Needs ")).toBe("dietary needs");
    const qs = questionsOf(ALL);
    expect(qs.map((q) => q.label)).toEqual(["Dietary needs", "Company", "Newsletter"]);
  });

  it("counts each answer by its label, not the stored option id", () => {
    const dietQ = questionsOf(ALL).find((q) => q.key === "dietary needs")!;
    expect(dietQ.choice).toBe(true);
    expect(dietQ.values).toEqual([{ value: "Vegan", count: 2 }, { value: "Vegetarian", count: 2 }]);
  });

  it("treats a text field as free text and a ticked box as yes or no", () => {
    const qs = questionsOf(ALL, { yes: "Sim", no: "Não" });
    expect(qs.find((q) => q.key === "company")!.choice).toBe(false);
    const news = qs.find((q) => q.key === "newsletter")!;
    expect(news.choice).toBe(true);
    expect(news.values.map((v) => v.value).sort()).toEqual(["Não", "Sim"]);
    expect(answerValues(marta, "newsletter", { yes: "Sim", no: "Não" })).toEqual(["Sim"]);
  });

  it("skips separators and questions nobody's form carries", () => {
    expect(questionsOf(ALL).some((q) => q.key === "about you")).toBe(false);
    expect(questionsOf([nina])).toEqual([]);
  });
});

describe("each filter", () => {
  it("ticket: any of the picked tickets", () => {
    expect(keys(applyFilters(ALL, f({ options: ["eb"] }), NOW))).toEqual(["lucas", "rui"]);
    expect(keys(applyFilters(ALL, f({ options: ["vip", "eb"] }), NOW))).toEqual(["marta", "tiago", "lucas", "rui"]);
  });

  it("how they got it", () => {
    expect(keys(applyFilters(ALL, f({ how: ["gift", "added"] }), NOW))).toEqual(["tiago", "rui"]);
  });

  it("paid: something versus nothing, with no payment and a zero payment both nothing", () => {
    expect(keys(applyFilters(ALL, f({ paid: "paid" }), NOW))).toEqual(["marta", "lucas"]);
    expect(keys(applyFilters(ALL, f({ paid: "nothing" }), NOW))).toEqual(["tiago", "rui", "nina"]);
  });

  it("date: last 7 and last 30 days, and an undated row fails both", () => {
    expect(keys(applyFilters(ALL, f({ date: "7d" }), NOW))).toEqual(["marta", "rui"]);
    expect(keys(applyFilters(ALL, f({ date: "30d" }), NOW))).toEqual(["marta", "tiago", "rui"]);
  });

  it("answer, is any of: matches across both forms", () => {
    expect(keys(applyFilters(ALL, f({ answers: [diet("any", ["Vegetarian"])] }), NOW))).toEqual(["marta", "lucas"]);
  });

  it("answer, is none of: only people who were asked", () => {
    // Nina's ticket asks no such question: she is not "not vegan", she is out.
    expect(keys(applyFilters(ALL, f({ answers: [diet("none", ["Vegan"])] }), NOW))).toEqual(["marta", "lucas"]);
    expect(matches(nina, f({ answers: [diet("none", ["Vegan"])] }), NOW)).toBe(false);
    expect(matches(nina, f({ answers: [diet("any", ["Vegan"])] }), NOW)).toBe(false);
  });

  it("answer, contains: case-insensitive, only on people who answered", () => {
    const company = { question: "company", label: "Company", mode: "contains" as const, values: [], text: "  acme " };
    expect(keys(applyFilters(ALL, f({ answers: [company] }), NOW))).toEqual(["marta"]);
  });

  it("an answer filter with nothing ticked narrows nothing and is not counted", () => {
    const empty = f({ answers: [diet("any", [])] });
    expect(activeCount(empty)).toBe(0);
    expect(keys(applyFilters(ALL, empty, NOW))).toEqual(keys(ALL));
    expect(answerColumns(empty)).toEqual([]);
  });
});

describe("combined filters", () => {
  it("add up: each one narrows further", () => {
    const both = f({ options: ["vip", "eb"], answers: [diet("any", ["Vegan"])], date: "30d" });
    expect(activeCount(both)).toBe(3);
    expect(keys(applyFilters(ALL, both, NOW))).toEqual(["tiago", "rui"]);
    expect(keys(applyFilters(ALL, { ...both, paid: "nothing" }, NOW))).toEqual(["tiago", "rui"]);
    expect(keys(applyFilters(ALL, { ...both, how: ["gift"] }, NOW))).toEqual(["tiago"]);
  });

  it("the answer column follows the answer filters in order", () => {
    const company = { question: "company", label: "Company", mode: "contains" as const, values: [], text: "a" };
    expect(answerColumns(f({ answers: [company, diet("any", ["Vegan"])] })).map((a) => a.label)).toEqual(["Company", "Dietary needs"]);
  });
});

describe("sort", () => {
  it("newest and oldest, with undated rows last either way", () => {
    expect(keys(sortPeople(ALL, "newest"))).toEqual(["marta", "rui", "tiago", "lucas", "nina"]);
    expect(keys(sortPeople(ALL, "oldest"))).toEqual(["lucas", "tiago", "rui", "marta", "nina"]);
  });

  it("name, A to Z, ignoring case", () => {
    expect(keys(sortPeople(ALL, "name"))).toEqual(["lucas", "marta", "nina", "rui", "tiago"]);
  });

  it("paid, highest first, ties by name", () => {
    expect(keys(sortPeople(ALL, "paid"))).toEqual(["marta", "lucas", "nina", "rui", "tiago"]);
  });

  it("does not reorder the list it was given", () => {
    const before = keys(ALL);
    sortPeople(ALL, "name");
    expect(keys(ALL)).toEqual(before);
  });
});

describe("group", () => {
  it("by ticket: in the event's ticket order, no ticket last, with counts and totals", () => {
    const groups = groupPeople(sortPeople(ALL, "name"), "option", ["eb", "vip"]);
    expect(groups.map((g) => g.key)).toEqual(["eb", "vip", ""]);
    expect(groups.map((g) => keys(g.people))).toEqual([["lucas", "rui"], ["marta", "tiago"], ["nina"]]);
    expect(groups[0]!.total).toEqual({ minor: 1500, currency: "EUR" });
    expect(groups[1]!.total).toEqual({ minor: 6000, currency: "EUR" });
    expect(groups[2]!.total).toBeNull();
  });

  it("by how they got it, unknown keys after the known ones", () => {
    const groups = groupPeople(ALL, "how", ["self", "added"]);
    expect(groups.map((g) => [g.key, g.people.length])).toEqual([["self", 3], ["added", 1], ["gift", 1]]);
  });

  it("has no total when the group paid in more than one currency", () => {
    const usd = person({ key: "sam", option: VIP, paid: { minor: 5000, currency: "USD" } });
    const [vip] = groupPeople([marta, usd], "option", ["vip"]);
    expect(vip!.people.length).toBe(2);
    expect(vip!.total).toBeNull();
  });
});

describe("group by buyer (T-514)", () => {
  it("puts the places a buyer paid for with their own place, in list order, and totals what they paid", () => {
    const own = person({ key: "t1", name: "Tomás", paid: { minor: 6500, currency: "EUR" } });
    const guest = person({ key: "t2", name: "Rui", buyer: { key: "t1", name: "Tomás" }, paid: { minor: 5000, currency: "EUR" } });
    const marta = person({ key: "m1", name: "Marta", paid: { minor: 6500, currency: "EUR" } });
    const groups = groupPeople([own, marta, guest], "buyer");
    expect(groups.map((g) => [g.key, g.people.map((p) => p.key)])).toEqual([["t1", ["t1", "t2"]], ["m1", ["m1"]]]);
    expect(groups[0]!.total).toEqual({ minor: 11500, currency: "EUR" });
  });

  it("keeps tickets bought only for others together under the buyer's key", () => {
    const a = person({ key: "c1", name: "Ana", buyer: { key: "e:joao@x.pt", name: "joao@x.pt" } });
    const b = person({ key: "c2", name: "Bea", buyer: { key: "e:joao@x.pt", name: "joao@x.pt" } });
    expect(groupPeople([a, b], "buyer").map((g) => g.people.length)).toEqual([2]);
  });
});
