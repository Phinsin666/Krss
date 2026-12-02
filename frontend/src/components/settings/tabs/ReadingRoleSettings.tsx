import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";
import { Select } from "@/components/ui/select";
import { ReadingStylePreview } from "@/components/settings/tabs/ReadingStylePreview";
import { RolePropRow, RoleStyleControls } from "@/components/settings/tabs/RoleStyleControls";
import { useReadingStyleEditor } from "@/hooks/useReadingStyleEditor";
import { useUISettingKey } from "@/hooks/useUISettings";
import { READING_ROLES, type ReadingRole } from "@/lib/reading-style";

/**
 * 设置 → 外观 →「按角色精修」。
 *
 * 只负责收「角色 × 精选属性」的编辑，正文（body）与加粗（strong）仍由上方
 * 「阅读与列表」里的字体/字号/行高/颜色/字重那几行负责（走旧扁平键），
 * 这样既不重复、也保证老用户升级后外观不变。
 *
 * 控件与正文就地编辑共用 `RoleStyleControls`；写入走 `useReadingStyleEditor`。
 */

/** 提供 UI 的角色（body/strong 交给上方阅读与列表）。顺序即展示顺序。 */
const EDIT_ROLES = READING_ROLES.filter(
  (role) => role !== "body" && role !== "strong",
) as ReadingRole[];

export function ReadingRoleSettings() {
  const { t } = useTranslation();
  const [role, setRole] = useState<ReadingRole>("title");
  const { readingStyle, setProp, resetRole } = useReadingStyleEditor();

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

  const roleStyle = readingStyle[role] ?? {};
  const hasOverride = Object.keys(roleStyle).length > 0;

  return (
    <div className="space-y-3 py-2">
      <ReadingStylePreview style={readingStyle} legacy={legacy} />

      <RolePropRow label={t("appearance_reading.role_label")}>
        <Select
          className="w-44"
          ariaLabel={t("appearance_reading.role_label")}
          value={role}
          onChange={(next) => setRole(next as ReadingRole)}
          options={EDIT_ROLES.map((r) => ({
            value: r,
            label: t(`appearance_reading.role_${r}`),
          }))}
        />
      </RolePropRow>

      <RoleStyleControls
        role={role}
        value={roleStyle}
        onSetProp={(prop, value) => setProp(role, prop, value)}
      />

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t("appearance_reading.role_default_hint")}
        </p>
        <Button
          size="sm"
          variant="tertiary"
          isDisabled={!hasOverride}
          onPress={() => resetRole(role)}
        >
          {t("appearance_reading.role_reset")}
        </Button>
      </div>
    </div>
  );
}
