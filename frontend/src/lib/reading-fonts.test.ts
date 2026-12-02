import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildLocalFontFaceCss,
  getLocalFonts,
  localFontValue,
  resolveLocalFontStack,
  resolveReadingFontStack,
  setLocalFonts,
  subscribeLocalFonts,
  type LocalFontInfo,
} from "./reading-fonts";

const sample: LocalFontInfo = {
  id: "Xiawu W05.ttf",
  name: "霞鹜文楷",
  format: "truetype",
  size: 1024,
  url: "/fonts/Xiawu%20W05.ttf",
};

afterEach(() => {
  setLocalFonts([]);
});

describe("reading-fonts 内置预设", () => {
  it("内置预设返回各自字体栈", () => {
    expect(resolveReadingFontStack("serif")).toContain("Charter");
    expect(resolveReadingFontStack("mono")).toContain("ui-monospace");
  });

  it("主题默认（空串）返回 undefined", () => {
    expect(resolveReadingFontStack("")).toBeUndefined();
  });
});

describe("自托管字体", () => {
  it("local:<id> 解析成 引号字体名 + 中文兜底栈", () => {
    setLocalFonts([sample]);
    const stack = resolveReadingFontStack(localFontValue(sample.id));
    expect(stack).toContain('"霞鹜文楷"');
    expect(stack).toContain("PingFang SC");
  });

  it("字体被删除后回退 undefined", () => {
    setLocalFonts([sample]);
    const value = localFontValue(sample.id);
    setLocalFonts([]);
    expect(resolveLocalFontStack(value)).toBeUndefined();
    expect(resolveReadingFontStack(value)).toBeUndefined();
  });

  it("未知 local: 前缀不影响内置预设查找", () => {
    expect(resolveReadingFontStack("local:不存在")).toBeUndefined();
  });

  it("字体名里的双引号会被转义", () => {
    setLocalFonts([{ ...sample, name: 'My "Font"' }]);
    expect(resolveLocalFontStack(localFontValue(sample.id))).toContain(
      '"My \\"Font\\""',
    );
  });

  it("buildLocalFontFaceCss 生成 @font-face 且空列表为空串", () => {
    expect(buildLocalFontFaceCss([])).toBe("");
    const css = buildLocalFontFaceCss([sample]);
    expect(css).toContain("@font-face");
    expect(css).toContain('font-family:"霞鹜文楷"');
    expect(css).toContain("format(\"truetype\")");
    expect(css).toContain('url("/fonts/Xiawu%20W05.ttf")');
  });

  it("setLocalFonts 会通知订阅者", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocalFonts(listener);
    setLocalFonts([sample]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getLocalFonts()).toHaveLength(1);
    unsubscribe();
    setLocalFonts([]);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
