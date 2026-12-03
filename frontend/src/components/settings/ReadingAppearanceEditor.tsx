import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertDialog, Button } from "@heroui/react";
import { RotateCcw } from "lucide-react";

import { ReadingStylePreview } from "@/components/settings/tabs/ReadingStylePreview";
import { ReadingRolePanel } from "@/components/settings/tabs/ReadingRolePanel";
import { useReadingStyleEditor } from "@/hooks/useReadingStyleEditor";
import { useUISettingKey } from "@/hooks/useUISettings";
import { READING_ROLES, resolveRoleDefaults, type ReadingRole } from "@/lib/reading-style";
import { cn } from "@/lib/utils";

/**
 * 「正文外观编辑器」——设置页与正文就地编辑**唯一**的角色编辑界面。
 *
 * 两个入口只换外壳与画布，编辑器本体是同一份：
 *  - 设置页：居中弹窗 + 样例画布（`showSample`，可点样例里的部位选角色）；
 *  - 正文页：右侧抽屉 + 真实文章画布（文章本身在抽屉后面）。
 *
 * 角色栏始终列全 10 个角色（标题/元信息/正文/小标题/引用/代码/表格/图片/链接/加粗）；
 * 正文页里某角色在本文没有实例时，面板仍可改（改动对该角色全局生效），只是画布上
 * 选不中——这比「本文没有就藏起来」更可预期。
 */
export function ReadingAppearanceEditor({
  showSample = false,
  initialRole = "body",
  className,
}: {
  /** 是否在编辑器内渲染可点击的样例画布（设置页用 true，正文抽屉用 false）。 */
  showSample?: boolean;
  /** 初始选中的角色（正文就地编辑时由被点元素传入）。 */
  initialRole?: ReadingRole;
  className?: string;
}) {
  const { t } = useTranslation();
  const [role, setRole] = useState<ReadingRole>(initialRole);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  // 正文里点了别的元素时，外部传入的 initialRole 变了要在渲染期同步（不用 effect，避免级联渲染）。
  const [seenInitial, setSeenInitial] = useState<ReadingRole>(initialRole);
  if (initialRole !== seenInitial) {
    setSeenInitial(initialRole);
    setRole(initialRole);
  }

  const { readingStyle, effectiveStyle, setProp, resetRole, hasRoleOverride, hasAnyOverride, resetAll } =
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

  // 小标题/引用/表格/正文段间距等默认值随全局字号变化，控件上要显示当前真实值。
  const roleDefaults = resolveRoleDefaults(role, {
    fontSize: typeof entryFontSize === "number" && entryFontSize > 0 ? entryFontSize : 16,
    lineHeight:
      typeof entryLineHeight === "number" && entryLineHeight > 0 ? entryLineHeight : 1.8,
  });

  const roleRail = (
    <div
      className="flex flex-wrap gap-1"
      role="group"
      aria-label={t("appearance_reading.role_label")}
    >
      {READING_ROLES.map((r) => (
        <Button
          key={r}
          size="sm"
          variant={r === role ? "secondary" : "ghost"}
          aria-pressed={r === role}
          onPress={() => setRole(r)}
        >
          {t(`appearance_reading.role_${r}`)}
        </Button>
      ))}
    </div>
  );

  // 角色栏 + 「全部恢复默认」：按钮常驻（不可用时置灰），不用先切到某个角色再一个个清。
  const roleRailRow = (
    <div className="flex items-start justify-between gap-2">
      {roleRail}
      <Button
        size="sm"
        variant="ghost"
        className="shrink-0"
        isDisabled={!hasAnyOverride}
        onPress={() => setConfirmResetAll(true)}
      >
        <RotateCcw className="size-3.5" />
        {t("appearance_reading.role_reset_all")}
      </Button>
    </div>
  );

  const panel = (
    <ReadingRolePanel
      role={role}
      value={effectiveStyle[role] ?? {}}
      onSetProp={(prop, value) => setProp(role, prop, value)}
      onReset={() => resetRole(role)}
      canReset={hasRoleOverride(role)}
      defaultOverrides={roleDefaults}
    />
  );

  const confirmDialog = (
    <AlertDialog>
      <Button className="hidden" aria-hidden />
      <AlertDialog.Backdrop
        isOpen={confirmResetAll}
        onOpenChange={(open) => !open && setConfirmResetAll(false)}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="max-w-lg">
            <AlertDialog.Header>
              <AlertDialog.Heading>
                {t("appearance_reading.role_reset_all_title")}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <div className="text-sm text-muted-foreground">
                {t("appearance_reading.role_reset_all_description")}
              </div>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button size="sm" variant="ghost" onPress={() => setConfirmResetAll(false)}>
                {t("actions.cancel")}
              </Button>
              <Button
                size="sm"
                onPress={() => {
                  resetAll();
                  setConfirmResetAll(false);
                }}
              >
                {t("appearance_reading.role_reset_all_confirm")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );

  if (showSample) {
    return (
      <div
        className={cn(
          "grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-stretch",
          className,
        )}
        style={{ height: "min(70vh, 620px)" }}
      >
        <div className="flex min-h-0 flex-col gap-2">
          <div className="min-h-0 flex-1">
            <ReadingStylePreview
              style={readingStyle}
              legacy={legacy}
              interactive
              onSelectRole={setRole}
            />
          </div>
          <p className="shrink-0 px-1 text-xs text-muted-foreground">
            {t("appearance_reading.role_edit_hint")}
          </p>
        </div>
        <div className="flex min-h-0 flex-col gap-2">
          {roleRailRow}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">{panel}</div>
        </div>
        {confirmDialog}
      </div>
    );
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-3", className)}>
      {roleRailRow}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">{panel}</div>
      {confirmDialog}
    </div>
  );
}
