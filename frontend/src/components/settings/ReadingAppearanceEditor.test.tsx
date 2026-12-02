import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const setUISetting = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh" } }),
}));

vi.mock("@/hooks/useUISettings", () => ({
  useUISettingKey: (key: string) =>
    ({
      readingStyle: {},
      entryFontFamily: "",
      entryFontSize: 16,
      entryLineHeight: 1.7,
      entryFontWeight: 400,
      entryFontColor: "",
      entryBoldFontColor: "",
    })[key],
  setUISetting,
}));

vi.mock("@/hooks/useLocalFonts", () => ({
  useLocalFonts: () => [],
}));

vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: ({
    value,
    onValueChange,
    options,
  }: {
    value: string;
    onValueChange: (v: string) => void;
    options: { value: string; label: string }[];
  }) => (
    <div data-value={value}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={`seg-${option.value}`}
          onClick={() => onValueChange(option.value)}
        >
          {option.value}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onChange,
    options,
  }: {
    value: string;
    onChange: (v: string) => void;
    options: { value: string; label: string }[];
  }) => (
    <div data-value={value}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/settings/tabs/EntryColorPicker", () => ({
  EntryColorPicker: ({ onChange }: { onChange: (hex: string) => void }) => (
    <button type="button" data-testid="color-picker" onClick={() => onChange("#ff0000")}>
      color
    </button>
  ),
}));

import { ReadingAppearanceEditor } from "@/components/settings/ReadingAppearanceEditor";

describe("ReadingAppearanceEditor", () => {
  it("渲染可点击预览与角色按钮，切到引用后可选斜体并写入 readingStyle", () => {
    render(<ReadingAppearanceEditor showSample />);

    // 预览存在
    expect(screen.getByText("示例标题：正文外观实时预览")).toBeTruthy();

    // 默认 body 角色有「字体」属性标签
    expect(
      screen.getByText("appearance_reading.role_prop_fontFamily"),
    ).toBeTruthy();

    // 切到「引用」角色（角色按钮的 label 即 i18n key）
    fireEvent.click(screen.getByText("appearance_reading.role_quote"));

    // 引用角色暴露「字体样式」属性
    expect(
      screen.getByText("appearance_reading.role_prop_fontStyle"),
    ).toBeTruthy();

    // 选斜体
    fireEvent.click(screen.getByTestId("seg-italic"));
    expect(setUISetting).toHaveBeenCalledWith("readingStyle", {
      quote: { fontStyle: "italic" },
    });
  });
});
