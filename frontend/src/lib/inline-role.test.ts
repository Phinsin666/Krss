import { describe, expect, it, beforeEach } from "vitest";
import { findInlineRole } from "@/lib/inline-role";

/**
 * 纯逻辑：DOM 节点 → 角色 的归类（不渲染 React）。
 * 保证「点哪都落到 10 个角色之一」，且标题里的链接归 title、表格取整张 table。
 */
function makeRoot(html: string): HTMLElement {
  const root = document.createElement("article");
  root.className = "entry-content";
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}

describe("findInlineRole", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("标题里的链接也算 title", () => {
    const root = makeRoot(`<header><h1 class="entry-title"><a href="#">标题</a></h1></header>`);
    const a = root.querySelector("a")!;
    expect(findInlineRole(a, root)).toEqual({ role: "title", el: root.querySelector(".entry-title") });
  });

  it("元信息行 → meta", () => {
    const root = makeRoot(`<div class="entry-meta"><span>来源</span></div>`);
    const span = root.querySelector("span")!;
    expect(findInlineRole(span, root)).toEqual({ role: "meta", el: root.querySelector(".entry-meta") });
  });

  it("小标题 → heading，段落里的加粗 → strong", () => {
    const root = makeRoot(`<div class="reading-prose"><h2>小节</h2><p>正文<strong>重点</strong></p></div>`);
    const h2 = root.querySelector("h2")!;
    expect(findInlineRole(h2, root)?.role).toBe("heading");
    const strong = root.querySelector("strong")!;
    expect(findInlineRole(strong, root)?.role).toBe("strong");
    const p = root.querySelector("p")!;
    expect(findInlineRole(p, root)?.role).toBe("body");
  });

  it("链接 → link，图片 → image，引用 → quote", () => {
    const root = makeRoot(
      `<div class="reading-prose"><p><a href="#">链接文字</a></p><img src="x.png" alt=""><blockquote>引用</blockquote></div>`,
    );
    expect(findInlineRole(root.querySelector("a")!, root)?.role).toBe("link");
    expect(findInlineRole(root.querySelector("img")!, root)?.role).toBe("image");
    expect(findInlineRole(root.querySelector("blockquote")!, root)?.role).toBe("quote");
  });

  it("点引用块里的正文段落 → quote（不是 body）", () => {
    const root = makeRoot(`<div class="reading-prose"><blockquote><p>引用正文</p></blockquote></div>`);
    const p = root.querySelector("blockquote p")!;
    expect(findInlineRole(p, root)).toEqual({ role: "quote", el: root.querySelector("blockquote") });
  });

  it("段落里的行内 <code> → body（只有代码块的 code 才是 code 角色）", () => {
    const root = makeRoot(`<div class="reading-prose"><p>行内 <code>x</code> 代码</p></div>`);
    const code = root.querySelector("p code")!;
    expect(findInlineRole(code, root)?.role).toBe("body");
  });

  it("代码块 → code（取整个 pre），表格 → table（取整个 table）", () => {
    const root = makeRoot(
      `<div class="reading-prose"><pre><code>const a = 1</code></pre><table><tbody><tr><td>格</td></tr></tbody></table></div>`,
    );
    const code = root.querySelector("code")!;
    expect(findInlineRole(code, root)).toEqual({ role: "code", el: root.querySelector("pre") });
    const td = root.querySelector("td")!;
    expect(findInlineRole(td, root)).toEqual({ role: "table", el: root.querySelector("table") });
  });

  it("根元素/无可归类节点 → null", () => {
    const root = makeRoot(`<div class="reading-prose"><div><span>裸 span</span></div></div>`);
    expect(findInlineRole(root, root)).toBeNull();
    expect(findInlineRole(root.querySelector("span")!, root)).toBeNull();
  });
});
