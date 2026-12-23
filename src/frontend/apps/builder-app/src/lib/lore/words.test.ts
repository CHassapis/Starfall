import { describe, expect, it } from "vitest";
import { applyOwnProperties, applyProperties, fraction, joinWords, numberWord, titleCase } from "./words";

describe("small wording", () => {
  it("joins lists, titles names and writes numbers", () => {
    expect(joinWords(["a"], "or")).toBe("a");
    expect(joinWords(["a", "b"], "or")).toBe("a or b");
    expect(joinWords(["a", "b", "c"], "and")).toBe("a, b, and c");
    expect(titleCase("the child of the test")).toBe("The Child of the Test");
    expect(titleCase("painter's supplies")).toBe("Painter's Supplies");
    expect([numberWord(2), numberWord(13), numberWord(24), numberWord(100), numberWord(1.5)]).toEqual(["two", "thirteen", "twenty-four", "100", "1½"]);
    expect([fraction(0.33), fraction(0.5), fraction(1.5), fraction(2), fraction(2.66), fraction(0.0625)]).toEqual(["⅓", "½", "1½", "2", "2⅔", "0.0625"]);
  });

  it("fills in properties with their changes, one after the other", () => {
    expect(applyProperties("{=amount1/v} cup, {=amount2/xt} jars, {=amount3/c} eggs", { amount1: 0.75, amount2: 2, amount3: 1.5 })).toBe("¾ cup, Two jars, 2 eggs");
    expect(applyProperties("{=baseName/at} {=baseName/l}", { baseName: "Axe" })).toBe("An axe");
    expect(applyProperties("{=missing}", {})).toBe("{=missing}");
  });

  it("fills a recipe's lines in from their own amounts, inside tags too", () => {
    const list = [{ type: "ingredient", entry: "{=amount1/c} large {@unit {=amount1}|egg|eggs}", amount1: 2 }, { type: "entries", name: "Sauce", entries: [{ type: "ingredient", entry: "{=amount1/v} cup stock", amount1: 0.5 }] }];
    expect(JSON.stringify(applyOwnProperties(list))).toContain("2 large {@unit 2|egg|eggs}");
    expect(JSON.stringify(applyOwnProperties(list))).toContain("½ cup stock");
  });
});
