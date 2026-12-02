import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";
import { X } from "lucide-react";
import { RoleStyleControls } from "@/components/settings/tabs/RoleStyleControls";
import { useReadingStyleEditor } from "@/hooks/useReadingStyleEditor";
import type { ReadingRole } from "@/lib/reading-style";

/**
 * 正文就地编辑的悬浮检查器。
 *
 * 点正文里某个角色 → 在点击元素旁浮出这个面板，只露该角色的精选属性。
 * 桌面是贴着元素的浮层；窄屏（<640px）改成底部 Sheet。
 * 位置用 `position: fixed` + `createPortal` 到 body，避免被正文滚动容器裁掉。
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
  anchor,
  onClose,
}: {
  role: ReadingRole;
  anchor: InlineAnchor;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const narrow = useIsNarrow();
  const { effectiveStyle, setProp, resetRole, hasRoleOverride } = useReadingStyleEditor();
  // 展示"生效值"（含旧扁平键回填），便于用户就地看到真实字号/字体等。
  const roleStyle = effectiveStyle[role] ?? {};
  const hasOverride = hasRoleOverride(role);

  // 桌面浮层：贴着元素下方；放不下就上移；左右夹在视口内。
  const PANEL_W = 336;
  const PANEL_MAX_H = Math.min(460, typeof window !== "undefined" ? window.innerHeight - 24 : 460);
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const left = Math.max(8, Math.min(anchor.left, vw - PANEL_W - 8));
  const preferredTop = anchor.bottom + 10;
  const top = Math.max(8, Math.min(preferredTop, vh - PANEL_MAX_H - 8));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const titleId = "reading-inline-title";

  const header = (
    <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
      <div id={titleId} className="text-sm font-semibold text-foreground">
        {t("appearance_reading.inline_editing")}
        <span className="ml-1.5 text-primary">{t(`appearance_reading.role_${role}`)}</span>
      </div>
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="tertiary"
          isDisabled={!hasOverride}
          onPress={() => resetRole(role)}
        >
          {t("appearance_reading.role_reset")}
        </Button>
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
    </div>
  );

  const body = (
    <div className="px-2 py-1">
      <RoleStyleControls
        role={role}
        value={roleStyle}
        onSetProp={(prop, value) => setProp(role, prop, value)}
      />
    </div>
  );

  return createPortal(
    <>
      <div
        className={
          narrow
            ? "fixed inset-0 z-[60] bg-black/30"
            : "fixed inset-0 z-[60] bg-transparent"
        }
        onClick={onClose}
        aria-hidden
      />
      {narrow ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-x-0 bottom-0 z-[61] max-h-[75vh] overflow-y-auto rounded-t-2xl border-t border-border/60 bg-popover shadow-lg [padding-bottom:calc(0.5rem+env(safe-area-inset-bottom))]"
        >
          <div className="sticky top-0 z-10 rounded-t-2xl bg-popover">
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border" />
            {header}
          </div>
          {body}
        </div>
      ) : (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          style={{ position: "fixed", left, top, width: PANEL_W, maxHeight: PANEL_MAX_H }}
          className="z-[61] flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-popover shadow-lg"
        >
          <div className="shrink-0">{header}</div>
          <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
        </div>
      )}
    </>,
    document.body,
  );
}
