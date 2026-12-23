import { describe, expect, it } from "vitest";
import { applyDefense, defenseFor, defenseWords } from "./defenses";

const d = { resistances: ["Fire", "Bludgeoning"], immunities: ["Poison"], vulnerabilities: ["Bludgeoning", "Radiant"] };

describe("defenses", () => {
  it("starts from what the sheet says about the type", () => {
    expect(defenseFor("Fire", d)).toBe("half");
    expect(defenseFor("fire", d)).toBe("half");
    expect(defenseFor("Poison", d)).toBe("none");
    expect(defenseFor("Radiant", d)).toBe("double");
    expect(defenseFor("Bludgeoning", d)).toBe("full"); // resistant and vulnerable: they cancel
    expect(defenseFor("Cold", d)).toBe("full");
    expect(defenseFor(null, d)).toBe("full");
    expect(defenseFor("Fire", null)).toBe("full");
  });

  it("puts them into words, leaving out what there is none of", () => {
    expect(defenseWords(d)).toEqual(["Resists Fire, Bludgeoning", "Immune to Poison", "Vulnerable to Bludgeoning, Radiant"]);
    expect(defenseWords({ resistances: [], immunities: ["Poison"], vulnerabilities: [] })).toEqual(["Immune to Poison"]);
    expect(defenseWords({ resistances: [], immunities: [], vulnerabilities: [] })).toEqual([]);
  });

  it("applies the mode, resistance rounding down", () => {
    expect(applyDefense(9, "half")).toBe(4);
    expect(applyDefense(9, "double")).toBe(18);
    expect(applyDefense(9, "none")).toBe(0);
    expect(applyDefense(9, "full")).toBe(9);
  });
});
