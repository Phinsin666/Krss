import type { ReadingRole } from "@/lib/reading-style";

/**
 * 正文就地编辑：把「DOM 节点」翻译成「角色」。
 *
 * 规则不是「每个节点都能点」，而是按语义就近归类（点段落里的加粗 → strong，
 * 点小标题 → heading），最后落到 10 个角色之一，与设置页的按角色精修一一对应。
 * 返回要描边/编辑的那个元素（表格取整个 table，代码取 pre，避免一格一格跳）。
 */

const TABLE_TAGS = new Set(["TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD"]);
const HEADING_TAGS = new Set(["H2", "H3", "H4", "H5", "H6"]);

function roleOfNode(el: Element): { role: ReadingRole; target: Element } | null {
  const tag = el.tagName;
  if (HEADING_TAGS.has(tag)) return { role: "heading", target: el };
  if (tag === "BLOCKQUOTE") return { role: "quote", target: el };
  if (tag === "PRE") return { role: "code", target: el };
  if (tag === "CODE") {
    // 只有代码块里的 <code> 才算「代码」角色；段落里的行内 <code> 仍归正文，
    // 否则点行内代码会误命中只作用于 pre 的代码样式。
    const pre = el.closest("pre");
    return pre ? { role: "code", target: pre } : null;
  }
  if (tag === "STRONG" || tag === "B") return { role: "strong", target: el };
  if (tag === "A") return { role: "link", target: el };
  if (tag === "IMG") return { role: "image", target: el };
  if (TABLE_TAGS.has(tag)) {
    const table = el.closest("table");
    return { role: "table", target: table ?? el };
  }
  if (tag === "P" || tag === "LI" || tag === "UL" || tag === "OL") {
    return { role: "body", target: el.tagName === "LI" || tag === "UL" || tag === "OL" ? el.closest("li, ul, ol") ?? el : el };
  }
  return null;
}

/**
 * 从点击目标向上找最近的可编辑角色。
 * 标题/元信息是 `header` 里的独立容器（不是 prose 角色），优先单独判定，
 * 这样点标题里的超链接也归到 title，而不是被当成本文链接。
 */
export function findInlineRole(
  target: Element | null,
  root: Element,
): { role: ReadingRole; el: Element } | null {
  if (!target) return null;

  const title = target.closest(".entry-title");
  if (title && root.contains(title)) return { role: "title", el: title };

  const meta = target.closest(".entry-meta");
  if (meta && root.contains(meta)) return { role: "meta", el: meta };

  // 引用块：正文在 DOM 里是 <blockquote><p>…</p></blockquote>，点正文段落时
  // 先命中 P（会判成 body），所以要在上溯前先看是否落在 blockquote 内。
  const quote = target.closest("blockquote");
  if (quote && root.contains(quote)) return { role: "quote", el: quote };

  let current: Element | null = target;
  while (current && current !== root) {
    const hit = roleOfNode(current);
    if (hit) return { role: hit.role, el: hit.target };
    current = current.parentElement;
  }
  return null;
}
