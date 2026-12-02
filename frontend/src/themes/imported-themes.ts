/**
 * 从 VS Code 商店导入的主题（只含配色 token）。
 *
 * 设计取舍：token 本身只存本地 localStorage，不随设置同步（体积大、且不同
 * 平台的商店主题可随时再导入）；设置同步只同步「选中了哪个主题 id」，换设备
 * 后若该 id 尚未导入，useTheme 会回退到内置默认主题。这是有意为之。
 *
 * 模块导入时会读取已存主题并向 document.head 注入一段 `[data-theme]` 样式，
 * 保证首屏 applyTheme 之前这些主题就可用。
 */
import { LS_KEYS, readLocalValue, writeLocalValue } from "@/lib/settings-storage";

export type ImportedThemeMode = "light" | "dark";

export interface ImportedTheme {
  id: string;
  name: string;
  mode: ImportedThemeMode;
  source: string;
  tokens: Record<string, string>;
  importedAt: number;
}

const STYLE_ELEMENT_ID = "krss-imported-theme-styles";

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((item) => typeof item === "string");
}

function parseTheme(value: unknown): ImportedTheme | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  const mode = raw.mode;
  if (
    typeof raw.id !== "string" ||
    raw.id === "" ||
    typeof raw.name !== "string" ||
    (mode !== "light" && mode !== "dark") ||
    typeof raw.source !== "string" ||
    !isStringRecord(raw.tokens) ||
    typeof raw.importedAt !== "number" ||
    !Number.isFinite(raw.importedAt)
  ) {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name,
    mode,
    source: raw.source,
    tokens: raw.tokens,
    importedAt: raw.importedAt,
  };
}

/** 读取全部已导入主题；非法条目直接忽略。 */
export function listImportedThemes(): ImportedTheme[] {
  const raw = readLocalValue(LS_KEYS.importedThemes);
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const themes: ImportedTheme[] = [];
  for (const item of parsed) {
    const theme = parseTheme(item);
    if (theme) {
      themes.push(theme);
    }
  }
  return themes;
}

export function getImportedTheme(id: string): ImportedTheme | undefined {
  return listImportedThemes().find((theme) => theme.id === id);
}

export function upsertImportedTheme(theme: ImportedTheme): void {
  const themes = listImportedThemes();
  const index = themes.findIndex((item) => item.id === theme.id);
  if (index >= 0) {
    themes[index] = theme;
  } else {
    themes.push(theme);
  }
  writeLocalValue(LS_KEYS.importedThemes, JSON.stringify(themes));
  syncImportedThemeStyles();
}

export function removeImportedTheme(id: string): void {
  const themes = listImportedThemes().filter((theme) => theme.id !== id);
  writeLocalValue(LS_KEYS.importedThemes, JSON.stringify(themes));
  syncImportedThemeStyles();
}

function escapeIdent(value: string): string {
  return value.replace(/["\\]/g, "\\$&");
}

/** 允许出现在注入样式里的值字符集：十六进制色、rgb/rgba/hsl 函数、数字与常用分隔符。
 *  值来源是 localStorage（可被篡改），这里只放行这些安全字符，防 CSS 注入。 */
const SAFE_CSS_VALUE = /^[#0-9a-zA-Z(),.%\s-]+$/;

function buildStylesheet(themes: ImportedTheme[]): string {
  return themes
    .map((theme) => {
      const declarations = Object.entries(theme.tokens)
        .filter(([name, value]) => name.startsWith("--") && SAFE_CSS_VALUE.test(value))
        .map(([name, value]) => `  ${name}: ${value};`)
        .join("\n");
      const selector = `[data-theme="${escapeIdent(theme.id)}"]`;
      return `${selector}{\n${declarations}\n}`;
    })
    .join("\n");
}

/** 向 document.head 注入/更新单个 <style>，把所有导入主题写成 `[data-theme]` 规则。 */
export function syncImportedThemeStyles(): void {
  if (typeof document === "undefined") {
    return;
  }
  const themes = listImportedThemes();
  let element = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!element) {
    element = document.createElement("style");
    element.id = STYLE_ELEMENT_ID;
    document.head.appendChild(element);
  }
  element.textContent = buildStylesheet(themes);
}

/** 给主题选择器用的选项（按 mode 过滤），颜色取该主题的 --background。 */
export function themeOptionsFromImported(mode: ImportedThemeMode): { id: string; name: string; color: string }[] {
  return listImportedThemes()
    .filter((theme) => theme.mode === mode)
    .map((theme) => ({
      id: theme.id,
      name: theme.name,
      color: theme.tokens["--background"] ?? "",
    }));
}

// 首屏就绪：模块加载即同步样式。
syncImportedThemeStyles();
