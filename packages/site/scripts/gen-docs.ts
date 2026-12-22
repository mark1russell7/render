// This script makes the review page and the decisions page of the site from docs/REVIEW.md and docs/DECISIONS.md.
// Thus the documents in the repository are the one source. In the review, the first cell of each defect row
// becomes a chip that shows the status of the regression test of the defect.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "./is-main.ts";

const BLOB = "https://github.com/mark1russell7/render/blob/main/docs/";
// The SHA-256 of the time table of REVIEW.md. public/data-stamps.json stamps that table as a fixed study of one version.
export const STUDY_TABLE_SHA256 = "12f7a8f1427495e80ed06180a0505326944b08fffb7e05d1cf57341ed141b38e";

/** MDX reads `{`, `}` and `<` as code. Outside code spans and fences, this function escapes them. */
export const escapeMdx = (text: string): string => {
  let fenced = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*```/u.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      return line
        .split(/(`[^`]*`)/u)
        .map((part, i) => (i % 2 === 1 ? part : part.replace(/[{}]/gu, (c) => `\\${c}`).replace(/</gu, "&lt;")))
        .join("");
    })
    .join("\n");
};

/** A relative link to another document becomes a link to the file on GitHub. */
export const linkDocs = (text: string, blob: string = BLOB): string =>
  text.replace(/\]\((?!https?:|#)(?:\.\/)?([^)]+)\)/gu, (_, target: string) => `](${blob}${target})`);

export interface Doc {
  readonly title: string;
  readonly description: string;
  readonly body: string;
}

/** This function reads the text of a document: its title (the first heading), its first paragraph and its body. */
export const parseDoc = (source: string): Doc => {
  const lines = source.replace(/\r\n/gu, "\n").split("\n");
  const titleLine = lines.findIndex((l) => l.startsWith("# "));
  const heading = lines[titleLine];
  if (heading === undefined) throw new Error("gen-docs: a document has no title line that starts with '# '");
  const body = lines.slice(titleLine + 1).join("\n").trim();
  const description = (body.split("\n\n")[0] ?? "").replace(/[`*]/gu, "").replace(/\s+/gu, " ").trim();
  return { title: heading.slice(2).trim(), description, body };
};

/** This function makes the front matter of a page. */
export const frontmatter = (title: string, description: string): string =>
  `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n---\n\n`;

/** This function makes the note at the top of a page: the page is generated, thus the reader changes the document. */
export const note = (file: string): string =>
  `{/* The script scripts/gen-docs.ts made this page from docs/${file}. Change that document, not this page. */}\n\n`;

/** This function returns the time table of the review text: the rows after the header `| Measurement | Time |`. */
export const studyTable = (body: string): string => /^\| Measurement \| Time \|\n(?:\|.*\n?)+/mu.exec(body)?.[0].trimEnd() ?? "";

/** This function returns the text of the review page, or it throws when the time table changed. */
export const reviewPage = (doc: Doc): string => {
  if (createHash("sha256").update(studyTable(doc.body)).digest("hex") !== STUDY_TABLE_SHA256) {
    throw new Error("gen-docs: the time table of docs/REVIEW.md changed. Give public/data-stamps.json its new date and version, then change STUDY_TABLE_SHA256.");
  }
  const mdx = linkDocs(escapeMdx(doc.body)).replace(/^\| (R-\d\d) \|/gmu, (_, id: string) => `| <Regression id="${id}" /> |`);
  return frontmatter(doc.title, doc.description) + 'import Regression from "../../../components/Regression.tsx";\n\n' + note("REVIEW.md") + mdx + "\n";
};

/** This function returns the text of the decisions page. */
export const decisionsPage = (doc: Doc): string => frontmatter(doc.title, doc.description) + note("DECISIONS.md") + linkDocs(escapeMdx(doc.body)) + "\n";

function run(): void {
  const site = join(dirname(fileURLToPath(import.meta.url)), "..");
  const docs = join(site, "..", "..", "docs");
  const out = join(site, "src", "content", "docs", "design");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "review.mdx"), reviewPage(parseDoc(readFileSync(join(docs, "REVIEW.md"), "utf8"))));
  writeFileSync(join(out, "decisions.mdx"), decisionsPage(parseDoc(readFileSync(join(docs, "DECISIONS.md"), "utf8"))));
  console.info("gen-docs: design/review.mdx and design/decisions.mdx");
}

if (isMain(import.meta.url)) run();
