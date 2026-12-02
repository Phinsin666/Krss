import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";
import { X } from "lucide-react";

import { ReadingAppearanceEditor } from "@/components/settings/ReadingAppearanceEditor";
import type { ReadingRole } from "@/lib/reading-style";

/**
 * 正文就地编辑的外壳（与设置页共用同一个 `ReadingAppearanceEditor`）。
 *
 * 桌面：贴右侧的抽屉（不挡正文，仍可继续点文中别的元素切换角色）；
 * 窄屏（<640px）：底部 Sheet。
 *
 * 这里只负责外壳；角色栏、控件、恢复默认都在编辑器里。`anchor` 参数仅为兼容旧调用
 * 保留，抽屉不再贴着被点元素定位（那是「浮层」形态，已按「按入口自动选壳」统一掉）。
 */
export interface InlineAnchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false,
  );
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return narrow;
}

export function ReadingInlineInspector({
  role,
  onClose,
}: {
  role: ReadingRole;
  anchor?: InlineAnchor | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const narrow = useIsNarrow();
  const titleId = "reading-inline-title";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const header = (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
      <div id={titleId} className="text-sm font-semibold text-foreground">
        {t("appearance_reading.role_editor_title")}
      </div>
      <Button
        size="sm"
        variant="ghost"
        isIconOnly
        autoFocus
        aria-label={t("appearance_reading.inline_close")}
        onPress={onClose}
      >
        <X className="size-4" />
      </Button>
    </div>
  );

  return createPortal(
    <>
      {narrow && (
        <div
          className="fixed inset-0 z-[60] bg-black/30"
          onClick={onClose}
          aria-hidden
        />
      )}
      {narrow ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-x-0 bottom-0 z-[61] flex max-h-[80vh] flex-col rounded-t-2xl border-t border-border/60 bg-popover shadow-lg [padding-bottom:calc(0.5rem+env(safe-area-inset-bottom))]"
        >
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" />
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <ReadingAppearanceEditor initialRole={role} />
          </div>
        </div>
      ) : (
        <aside
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          className="fixed right-0 top-0 z-[61] flex h-full w-full max-w-[380px] flex-col border-l border-border/60 bg-background shadow-2xl"
        >
          {header}
          <div className="min-h-0 flex-1 overflow-hidden p-3">
            <ReadingAppearanceEditor initialRole={role} />
          </div>
        </aside>
      )}
    </>,
    document.body,
  );
}
