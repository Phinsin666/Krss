/**
 * 「正文外观自定义体系」② 按角色（内容类型）的样式数据模型。
 *
 * 设计文档：docs/dev/design-正文外观自定义体系.md（§二 角色/属性矩阵、§三 数据模型）。
 *
 * 关键约定：
 *  - 可编辑单元是**角色/内容类型**（标题、元信息、正文、小标题、引用、代码、表格、图片、
 *    链接、加粗），不是每个 DOM 节点。点任意段落 = 改「所有段落」。
 *  - 每个角色只暴露 4~8 个语义属性（见 ROLE_DEFS），不是任意 CSS。
 *  - **未设置的属性 = 沿用现有渲染默认值**（即 L0 令牌的默认值 / 现有 Tailwind 类），
 *    因此空对象 `{}` 表示「整篇与改造前逐像素一致」。这是纯增量，不破坏现状。
 *  - 值最终映射为 `--reading-<role>-<prop>` CSS 变量（见 readingStyleToCssVars），
 *    由 ArticleProse 在正文根节点以 inline style 下发；CSS 规则一律 `var(--reading-…)`。
 *
 * 本模块是纯函数 + 类型，不依赖 React / 其它 hook，便于单测与被设置页、就地编辑复用。
 */

/** 可编辑的角色（内容类型）。顺序即 UI 展示顺序。 */
export const READING_ROLES = [
  "title",
  "meta",
  "body",
  "heading",
  "quote",
  "code",
  "table",
  "image",
  "link",
  "strong",
] as const;

export type ReadingRole = (typeof READING_ROLES)[number];

/** 一个角色的样式覆盖。所有字段可选；缺省 = 沿用默认渲染。 */
export interface RoleStyle {
  /** 字体族标识：""|"sans"|"serif"|"mono"|"local:<id>"|"manual:<name>"（语义同 entryFontFamily） */
  fontFamily?: string;
  /** 字号，px（heading 用 scale 而非绝对字号） */
  fontSize?: number;
  /** 字重 100–900（吸附到 100 的整数倍） */
  fontWeight?: number;
  /** 行高（无单位倍数） */
  lineHeight?: number;
  /** 文字颜色，hex（空串 = 跟随默认） */
  color?: string;
  /** 字距，px（可负） */
  letterSpacing?: number;
  /** 对齐 */
  textAlign?: "left" | "center" | "justify";
  /** 斜体开关 */
  fontStyle?: "normal" | "italic";
  /** 下间距，px */
  marginBottom?: number;
  /** 上间距，px */
  marginTop?: number;
  /** 水平内边距，px */
  paddingX?: number;
  /** 垂直内边距，px */
  paddingY?: number;
  /** 背景色，hex */
  backgroundColor?: string;
  /** 边框色，hex */
  borderColor?: string;
  /** 圆角，px */
  borderRadius?: number;
  /** 最大宽度，占容器百分比 */
  maxWidth?: number;
  /** 阴影开关（图片） */
  shadow?: boolean;
  /** 下划线开关（链接） */
  underline?: boolean;
  /** 下划线颜色，hex */
  underlineColor?: string;
  /** 下划线偏移，px */
  underlineOffset?: number;
  /** 标题整体缩放（相对正文，heading 专用） */
  scale?: number;
}

/** 整篇的按角色样式表。空对象 = 全部沿用默认。 */
export type ReadingStyleSettings = Partial<Record<ReadingRole, RoleStyle>>;

export type RoleStyleKey = keyof RoleStyle;

type PropType = "fontFamily" | "number" | "color" | "enum" | "boolean";

interface PropDef {
  type: PropType;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  values?: readonly string[];
}

/**
 * 每个属性的「类型 + 全局区间」。区间取覆盖所有角色需求的并集；
 * 个别角色更窄的区间用 ROLE_DEFS.<role>.ranges 精修（如 body.fontSize 沿用 [12,24]）。
 */
const PROP_DEFS: Record<RoleStyleKey, PropDef> = {
  fontFamily: { type: "fontFamily" },
  fontSize: { type: "number", min: 8, max: 72, step: 1, integer: true },
  fontWeight: { type: "number", min: 100, max: 900, step: 100 },
  lineHeight: { type: "number", min: 1.0, max: 3.0, step: 0.1 },
  color: { type: "color" },
  letterSpacing: { type: "number", min: -2, max: 10, step: 0.1 },
  textAlign: { type: "enum", values: ["left", "center", "justify"] },
  fontStyle: { type: "enum", values: ["normal", "italic"] },
  marginBottom: { type: "number", min: 0, max: 64, step: 1 },
  marginTop: { type: "number", min: 0, max: 64, step: 1 },
  paddingX: { type: "number", min: 0, max: 48, step: 1 },
  paddingY: { type: "number", min: 0, max: 32, step: 1 },
  backgroundColor: { type: "color" },
  borderColor: { type: "color" },
  borderRadius: { type: "number", min: 0, max: 32, step: 1 },
  maxWidth: { type: "number", min: 20, max: 100, step: 1, integer: true },
  shadow: { type: "boolean" },
  underline: { type: "boolean" },
  underlineColor: { type: "color" },
  underlineOffset: { type: "number", min: 0, max: 12, step: 1 },
  scale: { type: "number", min: 0.5, max: 2, step: 0.05 },
};

interface RoleDef {
  /** 该角色允许编辑的属性（顺序即 UI 里的呈现顺序） */
  props: readonly RoleStyleKey[];
  /** 覆盖 PROP_DEFS 的区间（更窄） */
  ranges?: Partial<Record<RoleStyleKey, { min?: number; max?: number }>>;
}

/**
 * 角色 → 允许属性。与设计文档 §二 的矩阵一一对应（去掉过于细枝末节、暂不做 UI 的属性）。
 */
const ROLE_DEFS: Record<ReadingRole, RoleDef> = {
  title: {
    props: [
      "fontFamily",
      "fontSize",
      "fontWeight",
      "lineHeight",
      "color",
      "letterSpacing",
      "textAlign",
      "marginBottom",
    ],
    ranges: { fontSize: { min: 18, max: 40 } },
  },
  meta: {
    props: ["fontSize", "fontWeight", "lineHeight", "color"],
    ranges: { fontSize: { min: 11, max: 16 } },
  },
  body: {
    props: [
      "fontFamily",
      "fontSize",
      "fontWeight",
      "lineHeight",
      "color",
      "letterSpacing",
      "textAlign",
      "marginBottom",
    ],
    // 沿用旧 entryFontSize/entryLineHeight 的区间，保证跨设备兼容
    ranges: { fontSize: { min: 12, max: 24 }, lineHeight: { min: 1.2, max: 2.4 } },
  },
  heading: {
    props: [
      "fontFamily",
      "fontWeight",
      "color",
      "letterSpacing",
      "scale",
      "marginTop",
      "marginBottom",
    ],
    ranges: { scale: { min: 0.8, max: 1.5 } },
  },
  quote: {
    props: [
      "fontFamily",
      "fontSize",
      "lineHeight",
      "color",
      "backgroundColor",
      "borderColor",
      "fontStyle",
    ],
    ranges: { fontSize: { min: 12, max: 24 } },
  },
  code: {
    props: [
      "fontFamily",
      "fontSize",
      "lineHeight",
      "color",
      "backgroundColor",
      "borderRadius",
      "paddingX",
      "paddingY",
    ],
    ranges: { fontSize: { min: 10, max: 20 } },
  },
  table: {
    props: ["fontSize", "color", "backgroundColor", "borderColor", "paddingX", "paddingY"],
    ranges: { fontSize: { min: 10, max: 20 } },
  },
  image: {
    props: ["borderRadius", "maxWidth", "shadow", "marginTop", "marginBottom"],
  },
  link: {
    props: ["color", "underline", "underlineColor", "underlineOffset"],
  },
  strong: {
    props: ["fontWeight", "color"],
    ranges: { fontWeight: { min: 600, max: 900 } },
  },
};

/** 只读元信息（供设置页 / 就地编辑生成控件）：角色允许的属性 + 每个属性的类型与区间。 */
export function getRoleDef(role: ReadingRole): {
  props: RoleStyleKey[];
  defs: Record<RoleStyleKey, PropDef & { min?: number; max?: number }>;
} {
  const roleDef = ROLE_DEFS[role];
  const defs = {} as Record<RoleStyleKey, PropDef & { min?: number; max?: number }>;
  for (const prop of roleDef.props) {
    const base = PROP_DEFS[prop];
    const range = roleDef.ranges?.[prop];
    defs[prop] = {
      ...base,
      ...(range?.min !== undefined ? { min: range.min } : {}),
      ...(range?.max !== undefined ? { max: range.max } : {}),
    };
  }
  return { props: [...roleDef.props], defs };
}

export function isReadingRole(value: unknown): value is ReadingRole {
  return typeof value === "string" && (READING_ROLES as readonly string[]).includes(value);
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** 校验并归一 hex 颜色；空串保留为「跟随默认」；非法返回 null。 */
function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampNumber(value: number, def: PropDef, range?: { min?: number; max?: number }): number {
  let min = range?.min ?? def.min ?? -Infinity;
  let max = range?.max ?? def.max ?? Infinity;
  if (min > max) [min, max] = [max, min];
  let next = Math.min(max, Math.max(min, value));
  if (def.integer) next = Math.round(next);
  else if (def.step) {
    // 吸附到 step 的整数倍，避免 1.8300000001 这类浮点尾巴
    const snapped = Math.round(next / def.step) * def.step;
    next = Number(snapped.toFixed(4));
  }
  return next;
}

/** 归一单个属性值；返回 `undefined` 表示「丢弃（视为未设置）」。 */
function sanitizeProp(
  prop: RoleStyleKey,
  raw: unknown,
  range?: { min?: number; max?: number },
): RoleStyle[RoleStyleKey] | undefined {
  const def = PROP_DEFS[prop];
  switch (def.type) {
    case "number": {
      if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
      return clampNumber(raw, def, range);
    }
    case "color": {
      const normalized = normalizeHexColor(raw);
      if (normalized === null || normalized === "") return undefined;
      return normalized;
    }
    case "boolean": {
      if (typeof raw !== "boolean") return undefined;
      return raw;
    }
    case "enum": {
      if (typeof raw !== "string") return undefined;
      if (!def.values || !def.values.includes(raw)) return undefined;
      return raw as RoleStyle[RoleStyleKey];
    }
    case "fontFamily": {
      if (typeof raw !== "string") return undefined;
      const trimmed = raw.trim();
      // 空串 = 跟随主题默认，等同于「未设置」，丢弃以保持存储精简
      if (!trimmed) return undefined;
      // 长度上限：字体名 / local:<id> 不会太长，防呆
      return trimmed.slice(0, 200);
    }
    default:
      return undefined;
  }
}

/** 归一单个角色的样式；返回 `undefined` 表示该角色整块「无覆盖」。 */
function sanitizeRoleStyle(role: ReadingRole, input: unknown): RoleStyle | undefined {
  if (!isPlainObject(input)) return undefined;
  const roleDef = ROLE_DEFS[role];
  const out: RoleStyle = {};
  for (const prop of roleDef.props) {
    if (!(prop in input)) continue;
    const value = sanitizeProp(prop, input[prop], roleDef.ranges?.[prop]);
    if (value !== undefined) {
      (out as Record<string, unknown>)[prop] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 归一整张样式表（服务端 / 导入 / 本地缓存的脏值都过这里）：
 * 只留认识的键、类型与区间都对得上的值；空角色整块丢弃。
 */
export function sanitizeReadingStyle(input: unknown): ReadingStyleSettings {
  if (!isPlainObject(input)) return {};
  const out: ReadingStyleSettings = {};
  for (const role of READING_ROLES) {
    const sanitized = sanitizeRoleStyle(role, input[role]);
    if (sanitized) out[role] = sanitized;
  }
  return out;
}

/** 旧扁平正文键 → 迁移到 body / strong 角色（只在新字段缺失时回填，绝不覆盖新值）。 */
export interface LegacyEntryFlat {
  entryFontFamily?: unknown;
  entryFontSize?: unknown;
  entryLineHeight?: unknown;
  entryFontColor?: unknown;
  entryBoldFontColor?: unknown;
  entryFontWeight?: unknown;
}

/**
 * 把旧版扁平正文设置（entryFontSize 等）作为 body / strong 角色的「默认值」回填。
 *
 * 语义：`readingStyle` 里已显式设置的字段优先；缺的字段用旧扁平值补上。这样：
 *  - 老用户升级后外观不变（旧的 6 项 → body/strong，值一致）；
 *  - 新设置页（阶段③）只读写 readingStyle，旧键成为只读的迁移来源，不再双写。
 * 纯函数，不修改入参。返回值经过一遍 sanitize，保证区间/类型合法。
 */
export function resolveReadingStyle(
  readingStyle: unknown,
  legacy: LegacyEntryFlat,
): ReadingStyleSettings {
  const base = sanitizeReadingStyle(readingStyle);
  const body: RoleStyle = { ...(base.body ?? {}) };
  const strong: RoleStyle = { ...(base.strong ?? {}) };

  if (body.fontFamily === undefined && typeof legacy.entryFontFamily === "string") {
    const ff = legacy.entryFontFamily.trim();
    if (ff) body.fontFamily = ff;
  }
  if (body.fontSize === undefined && typeof legacy.entryFontSize === "number") {
    const v = sanitizeProp("fontSize", legacy.entryFontSize, ROLE_DEFS.body.ranges?.fontSize);
    if (typeof v === "number") body.fontSize = v;
  }
  if (body.lineHeight === undefined && typeof legacy.entryLineHeight === "number") {
    const v = sanitizeProp("lineHeight", legacy.entryLineHeight, ROLE_DEFS.body.ranges?.lineHeight);
    if (typeof v === "number") body.lineHeight = v;
  }
  if (body.fontWeight === undefined && typeof legacy.entryFontWeight === "number") {
    const v = sanitizeProp("fontWeight", legacy.entryFontWeight);
    if (typeof v === "number") body.fontWeight = v;
  }
  if (body.color === undefined && typeof legacy.entryFontColor === "string") {
    const v = sanitizeProp("color", legacy.entryFontColor);
    if (typeof v === "string") body.color = v;
  }
  if (strong.color === undefined && typeof legacy.entryBoldFontColor === "string") {
    const v = sanitizeProp("color", legacy.entryBoldFontColor);
    if (typeof v === "string") strong.color = v;
  }

  const out: ReadingStyleSettings = { ...base };
  if (Object.keys(body).length > 0) out.body = body;
  if (Object.keys(strong).length > 0) out.strong = strong;
  return out;
}

/** 角色属性 → CSS 变量名：`--reading-<role>-<kebab-prop>`。 */
export function readingStyleVarName(role: ReadingRole, prop: RoleStyleKey): string {
  const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  return `--reading-${role}-${kebab}`;
}

/** 数值 → CSS 值串（带单位）；颜色/枚举/布尔原样映射。 */
function cssValue(prop: RoleStyleKey, value: RoleStyle[RoleStyleKey]): string | undefined {
  const def = PROP_DEFS[prop];
  switch (def.type) {
    case "number": {
      if (typeof value !== "number") return undefined;
      switch (prop) {
        case "fontSize":
        case "letterSpacing":
        case "marginTop":
        case "marginBottom":
        case "paddingX":
        case "paddingY":
        case "borderRadius":
        case "underlineOffset":
          return `${value}px`;
        case "maxWidth":
          return `${value}%`;
        default:
          // fontWeight / lineHeight / scale 是无单位数字
          return String(value);
      }
    }
    case "color":
    case "enum":
    case "fontFamily":
      return typeof value === "string" ? value : undefined;
    case "boolean": {
      if (typeof value !== "boolean") return undefined;
      // 布尔类由具体规则消费（如 image.shadow / link.underline），这里给 0/1 供 var 判断
      return value ? "1" : "0";
    }
    default:
      return undefined;
  }
}

/**
 * 把样式表展开成 CSS 变量表（供 ArticleProse 以 inline style 下发到正文根节点）。
 *
 * 只输出**显式设置**的字段；未设置的变量不出现，CSS 里的 `var(--reading-x, 默认值)`
 * 会自动回落到 L0 令牌默认值 —— 从而保证「未设置 = 与现状逐像素一致」。
 */
export function readingStyleToCssVars(style: ReadingStyleSettings): Record<string, string> {
  const vars: Record<string, string> = {};
  const sanitized = sanitizeReadingStyle(style);
  for (const role of READING_ROLES) {
    const roleStyle = sanitized[role];
    if (!roleStyle) continue;
    const allowed = new Set<RoleStyleKey>(ROLE_DEFS[role].props);
    for (const [prop, value] of Object.entries(roleStyle) as [RoleStyleKey, RoleStyle[RoleStyleKey]][]) {
      if (!allowed.has(prop)) continue;
      const css = cssValue(prop, value);
      if (css === undefined) continue;
      vars[readingStyleVarName(role, prop)] = css;
    }
  }
  return vars;
}
