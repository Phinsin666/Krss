import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";

import { ReadingStylePreview } from "@/components/settings/tabs/ReadingStylePreview";
import { ReadingRolePanel } from "@/components/settings/tabs/ReadingRolePanel";
import { useReadingStyleEditor } from "@/hooks/useReadingStyleEditor";
import { useUISettingKey } from "@/hooks/useUISettings";
import { READING_ROLES, type ReadingRole } from "@/lib/reading-style";

/**
 * 设置 → 外观 →「按角色精修」。
 *
 * 和正文里的「编辑外观」是同一个心智模型：**点哪里改哪里**。上方是可点击的
 * 实时样例（含全部角色），点某一块 → 右侧/下方面板改该角色的样式。
 * 不再用「角色下拉 + 预览」这种与就地编辑重复的形态，两处共用
 * `ReadingRolePanel` + `RoleStyleControls` + `useReadingStyleEditor`。
 *
 * 正文（body）与加粗（strong）在上方「阅读与列表」里也有入口，但这里同样可改，
 * 且写入同一份真实来源（旧扁平键），不会互相冻结。
 */
export function ReadingRoleSettings() {
  const { t } = useTranslation();
  const [role, setRole] = useState<ReadingRole>("body");
  const { readingStyle, effectiveStyle, setProp, resetRole, hasRoleOverride } =
    useReadingStyleEditor();

  const entryFontFamily = useUISettingKey("entryFontFamily") as string;
  const entryFontSize = useUISettingKey("entryFontSize") as number;
  const entryLineHeight = useUISettingKey("entryLineHeight") as number;
  const entryFontWeight = useUISettingKey("entryFontWeight") as number;
  const entryFontColor = useUISettingKey("entryFontColor") as string;
  const entryBoldFontColor = useUISettingKey("entryBoldFontColor") as string;

  const legacy = {
    entryFontFamily,
    entryFontSize,
    entryLineHeight,
    entryFontWeight,
    entryFontColor,
    entryBoldFontColor,
  };

  return (
    <div className="grid gap-4 py-2 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-2">
        <ReadingStylePreview
          style={readingStyle}
          legacy={legacy}
          interactive
          onSelectRole={setRole}
        />
        <p className="px-1 text-xs text-muted-foreground">
          {t("appearance_reading.role_edit_hint")}
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label={t("appearance_reading.role_label")}>
          {READING_ROLES.map((r) => (
            <Button
              key={r}
              size="sm"
              variant={r === role ? "secondary" : "ghost"}
              onPress={() => setRole(r)}
            >
              {t(`appearance_reading.role_${r}`)}
            </Button>
          ))}
        </div>

        <ReadingRolePanel
          role={role}
          value={effectiveStyle[role] ?? {}}
          onSetProp={(prop, value) => setProp(role, prop, value)}
          onReset={() => resetRole(role)}
          canReset={hasRoleOverride(role)}
        />
      </div>
    </div>
  );
}
