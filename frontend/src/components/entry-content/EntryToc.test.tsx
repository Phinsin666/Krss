import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EntryToc } from "./EntryToc";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function makeViewport(html: string) {
  const container = document.createElement("div");
  container.className = "entry-content-viewport";
  container.innerHTML = html;
  container.scrollTo = vi.fn();
  return container;
}

const articleHtml = `
  <article class="entry-content">
    <header><h1>文章大标题</h1></header>
    <div class="ai-summary-content"><h3>AI 摘要</h3></div>
    <div class="prose">
      <h2>第一章</h2>
      <p>正文</p>
      <h3>1.1 小节</h3>
    </div>
  </article>
`;

describe("EntryToc 正文悬浮目录", () => {
  it("没标题时不渲染", async () => {
    const container = makeViewport(`<article class="entry-content"><div class="prose"><p>没有标题</p></div></article>`);
    render(<EntryToc scrollNode={container} entryId="e1" />);

    await waitFor(() => {
      expect(screen.queryByLabelText("entry.toc")).toBeNull();
    });
    expect(document.querySelector("[data-toc-root]")).toBeNull();
  });

  it("收集「文章标题 + 正文小标题」，界面自带的块（AI 摘要）不算", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" tocDefaultExpanded />);

    const nav = await screen.findByLabelText("appearance_reading.toc_panel");
    await waitFor(() => {
      expect(within(nav).getAllByRole("button")).toHaveLength(3);
    });

    expect(screen.getByText("文章大标题")).toBeTruthy();
    expect(screen.getByText("第一章")).toBeTruthy();
    expect(screen.getByText("1.1 小节")).toBeTruthy();
    expect(screen.queryByText("AI 摘要")).toBeNull();
  });

  it("初始形态按 tocDefaultExpanded 决定：默认收起成目录条", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" />);

    const bar = await screen.findByLabelText("entry.toc");
    expect(bar.getAttribute("data-toc-bar")).toBe("true");
    expect(document.querySelector("[data-toc-panel]")).toBeNull();
    expect(
      document.querySelector("[data-toc-root]")?.getAttribute("data-expanded"),
    ).toBe("false");
  });

  it("tocDefaultExpanded 为真时初始展开为悬浮面板", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" tocDefaultExpanded />);

    const panel = await waitFor(() => {
      const el = document.querySelector("[data-toc-panel]");
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    expect(panel.getAttribute("data-pinned")).toBe("false");
    expect(
      document.querySelector("[data-toc-root]")?.getAttribute("data-expanded"),
    ).toBe("true");
  });

  it("单击目录条展开成面板", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" />);

    const bar = await screen.findByLabelText("entry.toc");
    fireEvent.click(bar);

    await waitFor(() => {
      expect(document.querySelector("[data-toc-panel]")).toBeTruthy();
    });
    expect(document.querySelector("[data-toc-bar]")).toBeNull();
  });

  it("点收起按钮回到目录条", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" tocDefaultExpanded />);

    const collapse = await screen.findByLabelText("appearance_reading.toc_collapse");
    fireEvent.click(collapse);

    await waitFor(() => {
      expect(document.querySelector("[data-toc-bar]")).toBeTruthy();
    });
    expect(document.querySelector("[data-toc-panel]")).toBeNull();
  });

  it("展开/收起时通过 onExpandedChange 通知外部（供正文让位判断）", async () => {
    const container = makeViewport(articleHtml);
    const onExpandedChange = vi.fn();
    render(
      <EntryToc
        scrollNode={container}
        entryId="e1"
        onExpandedChange={onExpandedChange}
      />,
    );

    const bar = await screen.findByLabelText("entry.toc");
    fireEvent.click(bar);
    expect(onExpandedChange).toHaveBeenLastCalledWith(true);

    const collapse = await screen.findByLabelText("appearance_reading.toc_collapse");
    fireEvent.click(collapse);
    expect(onExpandedChange).toHaveBeenLastCalledWith(false);
  });

  it("点固定按钮回调 onTocChange 带 pinned:true 并出现固定样式", async () => {
    const container = makeViewport(articleHtml);
    const onTocChange = vi.fn();
    render(
      <EntryToc
        scrollNode={container}
        entryId="e1"
        tocDefaultExpanded
        onTocChange={onTocChange}
      />,
    );

    const pin = await screen.findByLabelText("appearance_reading.toc_pin");
    fireEvent.click(pin);

    expect(onTocChange).toHaveBeenCalledWith({ pinned: true });
    await waitFor(() => {
      expect(
        document.querySelector("[data-toc-root]")?.getAttribute("data-pinned"),
      ).toBe("true");
    });
    expect(screen.getByLabelText("appearance_reading.toc_unpin")).toBeTruthy();
  });

  it("tocSide=left 时贴左边", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" tocSide="left" tocDefaultExpanded />);

    const panel = await waitFor(() => {
      const el = document.querySelector("[data-toc-panel]");
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    expect(panel.getAttribute("data-side")).toBe("left");
    expect(
      document.querySelector("[data-toc-root]")?.getAttribute("data-side"),
    ).toBe("left");
  });

  it("点标题会滚动正文容器到该标题", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" tocDefaultExpanded />);

    const button = await screen.findByText("1.1 小节");
    fireEvent.click(button);

    expect(container.scrollTo).toHaveBeenCalledTimes(1);
    expect(container.scrollTo).toHaveBeenCalledWith({
      top: expect.any(Number),
      behavior: "smooth",
    });
  });

  it("会给标题补 id 与滚动留白，跳转有落点", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" />);

    await waitFor(() => {
      expect(container.querySelectorAll(".prose h2[id]").length).toBe(1);
    });

    const heading = container.querySelector<HTMLElement>(".prose h2");
    expect(heading?.id).toBeTruthy();
    expect(heading?.style.scrollMarginTop).toBe("72px");
  });

  it("移动端抽屉贴边方向跟随 tocSide（左）", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" isMobile tocSide="left" />);

    const trigger = await screen.findByLabelText("entry.toc");
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog");
    expect(dialog.className).toContain("left-0");
    expect(dialog.className).not.toContain("right-0");
  });

  it("移动端抽屉默认贴右边", async () => {
    const container = makeViewport(articleHtml);
    render(<EntryToc scrollNode={container} entryId="e1" isMobile />);

    const trigger = await screen.findByLabelText("entry.toc");
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog");
    expect(dialog.className).toContain("right-0");
  });
});
