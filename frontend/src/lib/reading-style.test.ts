import { describe, expect, it } from "vitest";
import {
  READING_ROLES,
  ROLE_DEFAULTS,
  readingStyleToCssVars,
  readingStyleVarName,
  resolveReadingStyle,
  sanitizeReadingStyle,
  getRoleDef,
  resolveRoleDefaults,
} from "@/lib/reading-style";

describe("sanitizeReadingStyle", () => {
  it("非对象输入一律归为空对象", () => {
    expect(sanitizeReadingStyle(null)).toEqual({});
    expect(sanitizeReadingStyle("x")).toEqual({});
    expect(sanitizeReadingStyle([])).toEqual({});
    expect(sanitizeReadingStyle(42)).toEqual({});
  });

  it("丢掉不认识的角色与属性", () => {
    const out = sanitizeReadingStyle({
      bogusRole: { fontSize: 20 },
      body: { fontSize: 18, bogusProp: 1 },
    });
    expect(out).toEqual({ body: { fontSize: 18 } });
  });

  it("body.fontSize 沿用旧区间 [12,24]，越界夹回", () => {
    expect(sanitizeReadingStyle({ body: { fontSize: 99 } })).toEqual({ body: { fontSize: 24 } });
    expect(sanitizeReadingStyle({ body: { fontSize: 1 } })).toEqual({ body: { fontSize: 12 } });
    expect(sanitizeReadingStyle({ body: { fontSize: 17.6 } })).toEqual({ body: { fontSize: 18 } });
  });

  it("title.fontSize 区间 [18,40]，heading.scale 区间 [0.8,1.5]", () => {
    expect(sanitizeReadingStyle({ title: { fontSize: 90 } })).toEqual({ title: { fontSize: 40 } });
    expect(sanitizeReadingStyle({ heading: { scale: 3 } })).toEqual({ heading: { scale: 1.5 } });
    expect(sanitizeReadingStyle({ heading: { scale: 0.1 } })).toEqual({ heading: { scale: 0.8 } });
  });

  it("字重吸附到 100 的整数倍，strong 收窄到 [600,900]", () => {
    expect(sanitizeReadingStyle({ body: { fontWeight: 555 } })).toEqual({ body: { fontWeight: 600 } });
    // strong 允许 600–900，1000 夹到 900
    expect(sanitizeReadingStyle({ strong: { fontWeight: 1000 } })).toEqual({
      strong: { fontWeight: 900 },
    });
  });

  it("颜色只留合法 hex，空串与非 hex 丢弃", () => {
    expect(sanitizeReadingStyle({ body: { color: "#ABC" } })).toEqual({ body: { color: "#abc" } });
    expect(sanitizeReadingStyle({ body: { color: "" } })).toEqual({});
    expect(sanitizeReadingStyle({ body: { color: "red" } })).toEqual({});
    expect(sanitizeReadingStyle({ body: { color: "#12345678" } })).toEqual({
      body: { color: "#12345678" },
    });
  });

  it("fontFamily 空串丢弃、非法类型丢弃、正常保留", () => {
    expect(sanitizeReadingStyle({ body: { fontFamily: "  " } })).toEqual({});
    expect(sanitizeReadingStyle({ body: { fontFamily: 123 } })).toEqual({});
    expect(sanitizeReadingStyle({ body: { fontFamily: "local:my-font" } })).toEqual({
      body: { fontFamily: "local:my-font" },
    });
  });

  it("枚举与布尔按白名单/类型校验", () => {
    expect(sanitizeReadingStyle({ body: { textAlign: "justify" } })).toEqual({
      body: { textAlign: "justify" },
    });
    expect(sanitizeReadingStyle({ body: { textAlign: "right" } })).toEqual({});
    expect(sanitizeReadingStyle({ image: { shadow: true } })).toEqual({ image: { shadow: true } });
    expect(sanitizeReadingStyle({ image: { shadow: "yes" } })).toEqual({});
  });

  it("空角色整块丢弃", () => {
    expect(sanitizeReadingStyle({ title: {}, body: { fontSize: 16 } })).toEqual({
      body: { fontSize: 16 },
    });
  });
});

describe("resolveReadingStyle（旧扁平键迁移）", () => {
  it("旧键回填成 body / strong 的默认值", () => {
    const out = resolveReadingStyle(
      {},
      {
        entryFontFamily: "serif",
        entryFontSize: 15,
        entryLineHeight: 1.8,
        entryFontWeight: 500,
        entryFontColor: "#080a07",
        entryBoldFontColor: "#1b1b2b",
      },
    );
    expect(out.body).toEqual({
      fontFamily: "serif",
      fontSize: 15,
      lineHeight: 1.8,
      fontWeight: 500,
      color: "#080a07",
    });
    expect(out.strong).toEqual({ color: "#1b1b2b" });
  });

  it("新值优先，旧键不覆盖已显式设置字段", () => {
    const out = resolveReadingStyle(
      { body: { fontSize: 20 }, strong: { color: "#111111" } },
      { entryFontSize: 15, entryBoldFontColor: "#1b1b2b" },
    );
    expect(out.body?.fontSize).toBe(20);
    expect(out.strong?.color).toBe("#111111");
  });

  it("旧键为空/缺省时不产生 body 覆盖", () => {
    expect(resolveReadingStyle({}, {})).toEqual({});
    expect(resolveReadingStyle({}, { entryFontFamily: "" })).toEqual({});
  });

  it("旧键越界时按 body 区间夹回", () => {
    const out = resolveReadingStyle({}, { entryFontSize: 99 });
    expect(out.body?.fontSize).toBe(24);
  });
});

describe("readingStyleToCssVars", () => {
  it("变量名 kebab 化、单位正确", () => {
    const vars = readingStyleToCssVars({
      body: { fontSize: 18, lineHeight: 1.9, letterSpacing: 0.5, color: "#123456" },
      title: { fontWeight: 700 },
      image: { maxWidth: 80, shadow: true },
      link: { underlineOffset: 4, underline: false },
    });
    expect(vars).toMatchObject({
      "--reading-body-font-size": "18px",
      "--reading-body-line-height": "1.9",
      "--reading-body-letter-spacing": "0.5px",
      "--reading-body-color": "#123456",
      "--reading-title-font-weight": "700",
      "--reading-image-max-width": "80%",
      "--reading-image-shadow": "1",
      "--reading-link-underline-offset": "4px",
      "--reading-link-underline": "0",
    });
  });

  it("未设置的字段不产生变量（保证回落到默认）", () => {
    expect(readingStyleToCssVars({})).toEqual({});
    expect(readingStyleToCssVars({ body: {} })).toEqual({});
  });

  it("非法值被 sanitize 后不进变量表", () => {
    const vars = readingStyleToCssVars({ body: { color: "red" } });
    expect(vars).toEqual({});
  });
});

describe("元信息", () => {
  it("10 个角色都有定义，且属性都落在该角色白名单内", () => {
    expect(READING_ROLES).toHaveLength(10);
    for (const role of READING_ROLES) {
      const { props, defs } = getRoleDef(role);
      expect(props.length).toBeGreaterThan(0);
      for (const p of props) expect(defs[p]).toBeTruthy();
    }
  });

  it("readingStyleVarName 把驼峰转 kebab", () => {
    expect(readingStyleVarName("body", "fontSize")).toBe("--reading-body-font-size");
    expect(readingStyleVarName("title", "marginBottom")).toBe("--reading-title-margin-bottom");
  });
});

describe("ROLE_DEFAULTS 默认值", () => {
  it("每个角色的每个可设置项都有默认值（颜色/字体除外，它们显示「跟随默认」）", () => {
    for (const role of READING_ROLES) {
      const { props, defs } = getRoleDef(role);
      for (const prop of props) {
        // 颜色类与字体族在控件上显示「跟随默认」，不走 ROLE_DEFAULTS
        if (defs[prop].type === "color" || defs[prop].type === "fontFamily") continue;
        expect(ROLE_DEFAULTS[role]?.[prop], `${role}.${prop} 缺默认值`).toBeDefined();
      }
    }
  });

  it("布尔/枚举默认反映真实渲染（链接有下划线、图片有阴影、引用非斜体）", () => {
    expect(ROLE_DEFAULTS.link?.underline).toBe(true);
    expect(ROLE_DEFAULTS.image?.shadow).toBe(true);
    expect(ROLE_DEFAULTS.quote?.fontStyle).toBe("normal");
  });

  it("数值默认取自实测，而非行内代码/旧猜测", () => {
    expect(ROLE_DEFAULTS.title).toMatchObject({
      fontSize: 28,
      lineHeight: 1.2,
      letterSpacing: -0.56,
      marginBottom: 0,
    });
    expect(ROLE_DEFAULTS.code).toMatchObject({ borderRadius: 10, paddingX: 12, paddingY: 12 });
    expect(ROLE_DEFAULTS.table).toMatchObject({ fontSize: 14, paddingX: 8, paddingY: 8 });
    // 真实文章图片被 figure 包裹，img 自身无内外边距
    expect(ROLE_DEFAULTS.image).toMatchObject({ borderRadius: 4, marginTop: 0, marginBottom: 0 });
  });
});

describe("resolveRoleDefaults 随全局字号变化", () => {
  it("基准 16px 时与 ROLE_DEFAULTS 一致", () => {
    expect(resolveRoleDefaults("heading", { fontSize: 16 })).toMatchObject({
      marginTop: 48,
      marginBottom: 24,
    });
    expect(resolveRoleDefaults("body", { fontSize: 16 })).toMatchObject({ marginBottom: 20 });
    expect(resolveRoleDefaults("quote", { fontSize: 16, lineHeight: 1.8 })).toMatchObject({
      fontSize: 16,
      lineHeight: 1.8,
    });
    expect(resolveRoleDefaults("table", { fontSize: 16 })).toMatchObject({ fontSize: 14 });
  });

  it("基准 15px 时按 em 换算（h2 22.5px → 上 45 / 下 23、正文段距 19、表格 13、引用 15）", () => {
    expect(resolveRoleDefaults("heading", { fontSize: 15 })).toMatchObject({
      marginTop: 45,
      marginBottom: 23,
    });
    expect(resolveRoleDefaults("body", { fontSize: 15 })).toMatchObject({ marginBottom: 19 });
    expect(resolveRoleDefaults("quote", { fontSize: 15, lineHeight: 1.8 })).toMatchObject({
      fontSize: 15,
      lineHeight: 1.8,
    });
    expect(resolveRoleDefaults("table", { fontSize: 15 })).toMatchObject({ fontSize: 13 });
  });

  it("非法基准回落到 16px / 1.8", () => {
    expect(resolveRoleDefaults("heading", { fontSize: 0 })).toMatchObject({
      marginTop: 48,
      marginBottom: 24,
    });
    expect(resolveRoleDefaults("quote", { fontSize: Number.NaN, lineHeight: 0 })).toMatchObject({
      fontSize: 16,
      lineHeight: 1.8,
    });
  });
});
