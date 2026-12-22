import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decisionsPage, escapeMdx, frontmatter, linkDocs, note, parseDoc, reviewPage, studyTable } from "./gen-docs.ts";

const docs = join(import.meta.dirname, "..", "..", "..", "docs");

describe("escapeMdx", () => {
  it("escapes braces and angle brackets outside code", () => {
    expect(escapeMdx("a {b} <c>")).toBe("a \\{b\\} &lt;c>");
  });
  it("keeps code spans and fenced blocks as they are", () => {
    expect(escapeMdx("`{x}` and {y}")).toBe("`{x}` and \\{y\\}");
    expect(escapeMdx("```\n{x} <y>\n```\n{z}")).toBe("```\n{x} <y>\n```\n\\{z\\}");
  });
});

describe("linkDocs", () => {
  it("points a relative link at the file on GitHub and keeps absolute and anchor links", () => {
    expect(linkDocs("[a](./B.md) [b](C.md) [c](https://x/y) [d](#e)", "https://g/")).toBe("[a](https://g/B.md) [b](https://g/C.md) [c](https://x/y) [d](#e)");
  });
});

describe("parseDoc", () => {
  it("returns the title, the first paragraph and the body", () => {
    const doc = parseDoc("intro\n# The *title*\r\n\nFirst `para`\nline.\n\nSecond.\n");
    expect(doc.title).toBe("The *title*");
    expect(doc.description).toBe("First para line.");
    expect(doc.body).toBe("First `para`\nline.\n\nSecond.");
  });
  it("throws for a document with no title line", () => {
    expect(() => parseDoc("no title")).toThrow(/no title line/);
  });
});

describe("frontmatter and note", () => {
  it("quotes the title and the description, and names the source document", () => {
    expect(frontmatter('A "t"', "d")).toBe('---\ntitle: "A \\"t\\""\ndescription: "d"\n---\n\n');
    expect(note("X.md")).toContain("docs/X.md");
  });
});

describe("the pages of the repository documents", () => {
  const review = parseDoc(readFileSync(join(docs, "REVIEW.md"), "utf8"));
  it("keeps the time table of the review as the stamped study", () => {
    expect(studyTable(review.body).startsWith("| Measurement | Time |")).toBe(true);
    expect(() => reviewPage(review)).not.toThrow();
  });
  it("makes a chip for each defect row of the review", () => {
    expect(reviewPage(review)).toMatch(/^\| <Regression id="R-\d\d" \/> \|/mu);
  });
  it("throws when the time table changes", () => {
    expect(() => reviewPage({ ...review, body: review.body.replace("| Measurement | Time |", "| Measurement | Time | Extra |") })).toThrow(/time table/);
  });
  it("makes the decisions page with the note at the top", () => {
    const page = decisionsPage(parseDoc(readFileSync(join(docs, "DECISIONS.md"), "utf8")));
    expect(page.startsWith("---\ntitle: ")).toBe(true);
    expect(page).toContain("docs/DECISIONS.md");
  });
});
