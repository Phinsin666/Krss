import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";

import { ReadingStylePreview } from "@/components/settings/tabs/ReadingStylePreview";
import { ReadingAppearanceEditor } from "@/components/settings/ReadingAppearanceEditor";
import { useReadingStyleEditor } from "@/hooks/useReadingStyleEditor";
import { useUISettingKey } from "@/hooks/useUISettings";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * 设置 → 外观 →「按角色精修」的入口卡片。
 *
 * 只放一张**只读**小预览 + 「编辑外观」按钮；真正的编辑在一个居中弹窗里，
 * 弹窗内是 `ReadingAppearanceEditor`（样例画布）。这样设置页与正文就地编辑
 * 共用同一套角色与控件，不再是两套重复的 UI。
 */
export function ReadingAppearancePreviewCard() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { readingStyle } = useReadingStyleEditor();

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
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="pointer-events-none min-w-0 flex-1 overflow-hidden rounded-lg border border-border/60 bg-background/40">
        <div className="max-h-52 overflow-hidden">
          <ReadingStylePreview style={readingStyle} legacy={legacy} />
        </div>
      </div>
      <Button
        variant="secondary"
        className="shrink-0 self-stretch sm:self-center"
        onPress={() => setOpen(true)}
      >
        {t("appearance_reading.role_editor_open")}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl p-0">
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle>{t("appearance_reading.role_editor_title")}</DialogTitle>
            <DialogDescription>
              {t("appearance_reading.role_editor_desc")}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[75vh] overflow-auto p-5">
            <ReadingAppearanceEditor showSample />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
