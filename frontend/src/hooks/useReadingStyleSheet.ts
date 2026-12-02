import { useLayoutEffect } from "react";
import {
  readingStyleToCss,
  type ReadingStyleSettings,
} from "@/lib/reading-style";
import { resolveReadingFontStack } from "@/lib/reading-fonts";

/** 注入到 <head> 的按角色样式表节点 id（单例，重复调用就地更新）。 */
const STYLE_ID = "krss-reading-style-overrides";

/**
 * 把「正文外观自定义体系」的按角色样式注入页面。
 *
 * - 空样式表 → 生成空 CSS → 移除节点（回到纯默认，逐像素与改造前一致）。
 * - 样式表有值 → 生成 `.reading-prose…` 规则写入单一 `<style>`（换文章/换设置就地更新）。
 *
 * 依赖用 JSON 串比较，避免调用方每次渲染新建对象导致无谓重写。
 */
export function useReadingStyleSheet(readingStyle: ReadingStyleSettings): void {
  const key = JSON.stringify(readingStyle);

  useLayoutEffect(() => {
    const css = readingStyleToCss(JSON.parse(key) as ReadingStyleSettings, {
      resolveFontStack: resolveReadingFontStack,
    });

    let node = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!css) {
      if (node) node.remove();
      return;
    }
    if (!node) {
      node = document.createElement("style");
      node.id = STYLE_ID;
      document.head.appendChild(node);
    }
    if (node.textContent !== css) node.textContent = css;
  }, [key]);
}
