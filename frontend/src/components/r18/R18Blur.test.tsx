import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { R18Blur } from "./R18Blur";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({ "entry.r18_badge": "R18", "entry.r18_hint": "点击查看" })[key] ?? key,
  }),
}));

describe("R18Blur", () => {
  it("active=false 时原样渲染 children（不模糊、无 R18 徽标）", () => {
    const { container } = render(
      <R18Blur active={false}>
        <span>正文内容</span>
      </R18Blur>,
    );

    // children 可见
    expect(screen.getByText("正文内容")).toBeTruthy();
    // 没有徽标
    expect(screen.queryByText("R18")).toBeNull();
    // 没有应用任何模糊
    expect(container.querySelector('[style*="blur"]')).toBeNull();
  });

  it("active=true 时对内容应用模糊并显示 R18 徽标", () => {
    const { container } = render(
      <R18Blur active={true}>
        <span>正文内容</span>
      </R18Blur>,
    );

    // 内层模糊层存在，且带 blur(14px)
    const blurred = container.querySelector('[style*="blur(14px)"]');
    expect(blurred).not.toBeNull();
    // 内层带 inert：键盘 Tab 不再能聚焦到里面被模糊的 <a>/<button>（React 19 原生布尔属性）
    expect(blurred?.hasAttribute("inert")).toBe(true);
    // 徽标上的 R18 文案可见
    expect(screen.getByText("R18")).toBeTruthy();
    // 内容本身仍在（只是被模糊，不是移除）
    expect(screen.getByText("正文内容")).toBeTruthy();
  });

  it("包裹在可点击卡片里时，点模糊内容/徽标仍能触发卡片 onClick（点击穿透）", () => {
    const onClick = vi.fn();
    render(
      <div data-testid="card" onClick={onClick}>
        <R18Blur active={true}>
          <span>正文内容</span>
        </R18Blur>
      </div>,
    );

    // 点被模糊的正文（非卡片本身）——事件应冒泡/穿透到卡片自己的 onClick
    fireEvent.click(screen.getByText("正文内容"));
    // 点徽标同样不应拦截
    fireEvent.click(screen.getByText("R18"));

    expect(onClick).toHaveBeenCalledTimes(2);
  });
});
