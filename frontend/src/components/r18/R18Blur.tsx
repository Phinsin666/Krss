import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

interface R18BlurProps {
  /** 是否模糊：false 时原样渲染 children（零包裹、零副作用） */
  active: boolean;
  children: ReactNode;
  /** 追加在最外层包裹上的类名（用于承接原来的布局类） */
  className?: string;
  /**
   * 是否显示居中的 R18 徽标（默认 `true`）。
   * 同一张卡只需要一个徽标时，次要区域（如缩略图）传 `false` 只模糊不挂徽标。
   */
  showBadge?: boolean;
  /**
   * 让内层模糊层撑满高度（照片墙那种整块 canvas / 满高容器需要）。
   * 普通卡片不需要，保持 `false` 让内层高度由内容决定。
   */
  fill?: boolean;
}

/**
 * R18 内容模糊原语：把「会被看到的视觉内容」整块模糊，并盖一个居中的 R18 徽标。
 *
 * 关键约定：
 * - `active === false` 时直接 `<>{children}</>`，不插任何 DOM，保证与原来完全一致。
 * - `active === true` 时外层 `relative overflow-hidden` 包裹，内层子节点模糊
 *   （`filter: blur(14px)` + 轻微 `scale(1.04)`），并 `pointer-events-none` +
 *   `aria-hidden`；徽标层同样 `pointer-events-none` —— 于是点击会穿透到卡片外壳
 *   自己的 onClick（点开详情/灯箱）。
 * - 只包裹「视觉内容」，不要把整张卡（含 onClick 的外壳）塞进来，否则点击会被
 *   `pointer-events-none` 吞掉。
 */
export function R18Blur({
  active,
  children,
  className,
  showBadge = true,
  fill = false,
}: R18BlurProps) {
  const { t } = useTranslation();

  if (!active) return <>{children}</>;

  return (
    <div className={cn("relative overflow-hidden", className)}>
      <div
        aria-hidden
        inert
        className={cn("pointer-events-none select-none", fill && "h-full w-full")}
        style={{
          filter: "blur(14px)",
          transform: "scale(1.04)",
          transformOrigin: "center",
        }}
      >
        {children}
      </div>

      {/* 居中徽标：pointer-events-none，点击穿透到卡片 onClick */}
      {showBadge ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            className={cn(
              "pointer-events-none inline-flex items-center gap-1.5 rounded-full",
              "bg-background/90 px-3 py-1.5 text-foreground shadow-sm ring-1 ring-border/70",
            )}
          >
            <Lock className="size-3.5 shrink-0" strokeWidth={2.25} />
            <span className="text-sm font-semibold tracking-wide">
              {t("entry.r18_badge")}
            </span>
            <span className="text-xs font-normal text-muted-foreground">
              {t("entry.r18_hint")}
            </span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
