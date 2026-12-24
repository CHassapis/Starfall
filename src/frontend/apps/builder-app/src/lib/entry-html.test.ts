import { describe, expect, it } from "vitest";
import { headingsUnder } from "./entry-html";

const levels = (html: string, under: number) => [...headingsUnder(html, under).matchAll(/<h(\d) aria-level="(\d)"/g)].map((m) => `h${m[1]}:${m[2]}`);

describe("the headings of an entry's text", () => {
  it("follow the title above it one level at a time, whatever the text starts with", () => {
    expect(levels("<p>a</p><h5>One</h5><p>b</p><h5>Two</h5>", 3)).toEqual(["h5:4", "h5:4"]);
    expect(levels("<h4>Part</h4><h6>Deep</h6><h5>Less deep</h5><h4>Next</h4>", 2)).toEqual(["h4:3", "h6:4", "h5:4", "h4:3"]);
    // a text that starts with the smaller one
    expect(levels("<h5>First</h5><h4>Then</h4><h5>In it</h5>", 3)).toEqual(["h5:4", "h4:4", "h5:5"]);
  });

  it("leaves the rest of the text as it is, and no level beyond six", () => {
    expect(headingsUnder('<header>x</header><p class="h5">y</p>', 3)).toBe('<header>x</header><p class="h5">y</p>');
    expect(headingsUnder('<h5 class="k">One</h5>', 3)).toBe('<h5 aria-level="4" class="k">One</h5>');
    expect(levels("<h3>a</h3><h4>b</h4><h5>c</h5>", 5)).toEqual(["h3:6", "h4:6", "h5:6"]);
  });
});
