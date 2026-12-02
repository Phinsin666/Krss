/**
 * 正文字体预设 —— 只列系统自带字体族，避免联网拉 Google Fonts
 * （Nextflux 会按需下载字体；这里刻意保持「零外部请求」）
 */

export interface ReadingFontOption {
  /** 存进 UI 设置的值；空串 = 跟随主题默认字体 */
  value: string;
  /** i18n key 后缀，文案在 locales 的 reading_font.* */
  labelKey: string;
  stack: string;
}

export const readingFonts: ReadingFontOption[] = [
  {
    value: "",
    labelKey: "theme_default",
    stack: "",
  },
  {
    value: "sans",
    labelKey: "sans",
    stack:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  },
  {
    value: "serif",
    labelKey: "serif",
    // 长文阅读衬线栈：西文优先 Charter / Iowan / Palatino（可读性与书卷气好），
    // 中文落到宋体系（macOS Songti SC / STSong，跨平台 Noto Serif CJK / 思源宋体）。
    // 全部系统字体，零外部请求。
    stack:
      'Charter, "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", serif',
  },
  {
    value: "mono",
    labelKey: "mono",
    stack:
      'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
  },
];

export function resolveReadingFontStack(value: string): string | undefined {
  const local = resolveLocalFontStack(value);
  if (local) return local;
  const option = readingFonts.find((item) => item.value === value);
  return option?.stack ? option.stack : undefined;
}

/**
 * 自托管字体（issue #6）：用户在「设置 → 外观 → 正文字体」里可选 data/fonts 下
 * 上传或放入的字体。选择值用 `local:<存储文件名>`，与四个内置预设（空串/sans/
 * serif/mono）区分开。字体列表由 useLocalFonts 拉取后登记到这里，resolve 时把
 * `local:<id>` 解析成「该字体名 + 中文兜底栈」。
 */
export const LOCAL_FONT_PREFIX = "local:";

/** 自托管字体的最小信息（与后端 /api/fonts 返回一致）。 */
export interface LocalFontInfo {
  id: string;
  name: string;
  format: string;
  size: number;
  url: string;
}

/** local:<id> → 字体信息 */
export function localFontValue(id: string): string {
  return LOCAL_FONT_PREFIX + id;
}

/** 内置预设外的字体统一接这套兜底，避免缺字（尤其中文）落到浏览器默认的丑字体。 */
const LOCAL_FONT_FALLBACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// 模块级登记表 + 订阅：useLocalFonts 拉取后写入，ArticleProse / 设置页据此重渲染。
let localFonts: LocalFontInfo[] = [];
const localFontListeners = new Set<() => void>();

/** 登记当前可用的自托管字体（引用变化才通知，供 useSyncExternalStore 使用）。 */
export function setLocalFonts(fonts: LocalFontInfo[]): void {
  localFonts = fonts;
  for (const listener of localFontListeners) listener();
}

export function getLocalFonts(): LocalFontInfo[] {
  return localFonts;
}

export function subscribeLocalFonts(listener: () => void): () => void {
  localFontListeners.add(listener);
  return () => {
    localFontListeners.delete(listener);
  };
}

function cssQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** 把 `local:<id>` 解析成字体栈；找不到（字体被删）返回 undefined。 */
export function resolveLocalFontStack(value: string): string | undefined {
  if (typeof value !== "string" || !value.startsWith(LOCAL_FONT_PREFIX)) {
    return undefined;
  }
  const id = value.slice(LOCAL_FONT_PREFIX.length);
  const font = localFonts.find((item) => item.id === id);
  if (!font) return undefined;
  return `${cssQuote(font.name)}, ${LOCAL_FONT_FALLBACK}`;
}

/** 由自托管字体列表生成 @font-face 样式文本（供注入 <style>）。 */
export function buildLocalFontFaceCss(fonts: LocalFontInfo[]): string {
  return fonts
    .map(
      (font) =>
        `@font-face{font-family:${cssQuote(font.name)};src:url(${cssQuote(font.url)}) format(${cssQuote(font.format)});font-display:swap;}`,
    )
    .join("\n");
}
