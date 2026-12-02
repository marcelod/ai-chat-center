/**
 * Lists glued to the line above, opened the way the Claude Code terminal shows them.
 *
 * CommonMark lets an ordered list interrupt a paragraph only when it starts at 1, and a single newline inside a
 * paragraph is a space. So Claude's "**Next steps:**\n5. do X\n6. do Y" renders as one run-on paragraph, while
 * the terminal (which keeps the newlines) shows a list. This pass parses the text once, finds the lines of
 * paragraphs (never code, tables, headings or HTML) that start a list item, and puts a blank line before the first
 * of each paragraph, so the second parse sees a tight list. Everything outside paragraphs is left as it is.
 */

/** A node of the Markdown tree, as far as this pass needs it. */
interface MdNode {
  type: string;
  children?: MdNode[];
  position?: { start: { line: number; column: number }; end: { line: number } };
}

type Parse = (doc: string) => MdNode;

/** A list item start: `N.` or `N)` (up to 9 digits, as CommonMark) or `-`, `*`, `+`, then a space and some text. */
const ITEM_RE = /^(?:\d{1,9}[.)]|[-*+])[ \t]+\S/;
/** The container prefix of a line: indentation and blockquote markers. */
const PREFIX_RE = /^[ \t>]*/;
/** A cheap test that the text has a candidate line at all, to skip the extra parse for most messages. */
const CANDIDATE_RE = /\n[ \t>]*(?:\d{1,9}[.)]|[-*+])[ \t]+\S/;

/** Lines (1-based) after the first that an inline node spanning several lines covers: not to be split. */
function coveredLines(node: MdNode, out: Set<number>) {
  for (const child of node.children ?? []) {
    const p = child.position;
    if ((child.type === 'inlineCode' || child.type === 'html') && p) for (let l = p.start.line + 1; l <= p.end.line; l++) out.add(l);
    coveredLines(child, out);
  }
}

/** The 1-based lines, one per paragraph at most, that start a list item glued to the text above. */
function gluedItemLines(tree: MdNode, lines: string[]): number[] {
  const found: number[] = [];
  const visit = (node: MdNode) => {
    if (node.type === 'paragraph' && node.position) {
      const { start, end } = node.position;
      const covered = new Set<number>();
      coveredLines(node, covered);
      for (let l = start.line + 1; l <= end.line; l++) {
        if (covered.has(l)) continue;
        const line = lines[l - 1] ?? '';
        const prefix = PREFIX_RE.exec(line)?.[0] ?? '';
        // Indented 4+ columns past the paragraph's own start, the line would turn into an indented code block.
        if (prefix.length - (start.column - 1) >= 4) continue;
        // Only the first: once the list is open, the lines after it parse as its items (or their lazy text).
        if (ITEM_RE.test(line.slice(prefix.length))) {
          found.push(l);
          break;
        }
      }
      return;
    }
    // Code, tables, headings (setext included), HTML and the like are never touched.
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  return found;
}

/**
 * The text with a blank line before each list item glued to a paragraph line. Inside a blockquote the blank
 * line keeps the quote markers (`>`), so the list stays in the quote. `parse`: the same parser that renders it.
 */
export function openGluedLists(text: string, parse: Parse): string {
  if (!CANDIDATE_RE.test(text)) return text;
  const lines = text.split('\n');
  const glued = new Set(gluedItemLines(parse(text), lines));
  if (glued.size === 0) return text;
  const out: string[] = [];
  lines.forEach((line, i) => {
    if (glued.has(i + 1)) out.push((PREFIX_RE.exec(line)?.[0] ?? '').replace(/[ \t]+$/, '').replace(/[ \t]+(?=>)/g, ''));
    out.push(line);
  });
  return out.join('\n');
}

/**
 * Remark plugin: wraps the parser (set by remark-parse, which react-markdown always runs first) so the text is
 * parsed with glued lists opened. It reads the GFM extensions at parse time, so its place among the plugins
 * does not matter.
 */
export function remarkOpenLists(this: { parser?: (doc: string, file: never) => MdNode }) {
  const parse = this.parser;
  if (!parse) return;
  this.parser = (doc, file) => parse(openGluedLists(doc, (d) => parse(d, file)), file);
}
