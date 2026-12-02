import { useCallback } from "react";
import { setUISetting, useUISettingKey } from "@/hooks/useUISettings";
import type {
  ReadingRole,
  ReadingStyleSettings,
  RoleStyle,
  RoleStyleKey,
} from "@/lib/reading-style";

/**
 * 读写 `readingStyle`（按角色样式表）的统一入口。
 *
 * 设置页与正文就地编辑都用它，保证「空值即删除该属性、角色为空即删除该角色」
 * 的语义只有一处实现，避免两套写入逻辑漂移。
 */
export function useReadingStyleEditor() {
  const raw = useUISettingKey("readingStyle") as ReadingStyleSettings | undefined;
  const readingStyle: ReadingStyleSettings = raw ?? {};

  const setProp = useCallback(
    (role: ReadingRole, prop: RoleStyleKey, value: unknown) => {
      const next: ReadingStyleSettings = { ...readingStyle };
      const current: RoleStyle = { ...(next[role] ?? {}) };
      if (value === undefined || value === null || value === "") {
        delete current[prop];
      } else {
        (current as Record<string, unknown>)[prop] = value;
      }
      if (Object.keys(current).length > 0) next[role] = current;
      else delete next[role];
      setUISetting("readingStyle", next);
    },
    // readingStyle 是每次渲染的新对象引用，用序列化后的内容做依赖更稳
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(readingStyle)],
  );

  const resetRole = useCallback(
    (role: ReadingRole) => {
      const next: ReadingStyleSettings = { ...readingStyle };
      delete next[role];
      setUISetting("readingStyle", next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(readingStyle)],
  );

  return { readingStyle, setProp, resetRole };
}
