import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Label, NumberField } from "@heroui/react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { EntryColorPicker } from "@/components/settings/tabs/EntryColorPicker";
import { ReadingStylePreview } from "@/components/settings/tabs/ReadingStylePreview";
import { setUISetting, useUISettingKey } from "@/hooks/useUISettings";
import { useLocalFonts } from "@/hooks/useLocalFonts";
import {
  getRoleDef,
  READING_ROLES,
  type ReadingRole,
  type ReadingStyleSettings,
  type RoleStyle,
  type RoleStyleKey,
} from "@/lib/reading-style";
import { localFontValue, readingFonts } from "@/lib/reading-fonts";

/**
 * 设置 → 外观 →「按角色精修」。
 *
 * 只负责收「角色 × 精选属性」的编辑，正文（body）与加粗（strong）仍由上方
 * 「阅读与列表」里的字体/字号/行高/颜色/字重那几行负责（走旧扁平键），
 * 这样既不重复、也保证老用户升级后外观不变。
 *
 * 所有改动即时写 `readingStyle`（shared 区，跨设备同步），预览随之刷新。
 */

/** 提供 UI 的角色（body/strong 交给上方阅读与列表）。顺序即展示顺序。 */
const EDIT_ROLES = READING_ROLES.filter(
  (role) => role !== "body" && role !== "strong",
) as ReadingRole[];

/** 数字属性按 step 决定小数位：0.1/0.05 → 1~2 位。 */
function fractionDigits(step?: number): number {
  if (!step) return 0;
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

function RolePropRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 py-2">
      <div className="text-sm text-foreground">
        {label}
        {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export function ReadingRoleSettings() {
  const { t } = useTranslation();
  const localFonts = useLocalFonts();
  const [role, setRole] = useState<ReadingRole>("title");

  const readingStyleRaw = useUISettingKey("readingStyle") as
    | ReadingStyleSettings
    | undefined;
  const readingStyle = readingStyleRaw ?? {};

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

  const { props, defs } = getRoleDef(role);
  const roleStyle: RoleStyle = readingStyle[role] ?? {};
  const hasOverride = Object.keys(roleStyle).length > 0;

  const setProp = (prop: RoleStyleKey, raw: unknown) => {
    const next: ReadingStyleSettings = { ...readingStyle };
    const current: RoleStyle = { ...(next[role] ?? {}) };
    if (raw === undefined || raw === null || raw === "") {
      delete current[prop];
    } else {
      (current as Record<string, unknown>)[prop] = raw;
    }
    if (Object.keys(current).length > 0) next[role] = current;
    else delete next[role];
    setUISetting("readingStyle", next);
  };

  const resetRole = () => {
    const next: ReadingStyleSettings = { ...readingStyle };
    delete next[role];
    setUISetting("readingStyle", next);
  };

  const fontFamilyOptions = [
    { value: "", label: t("appearance_reading.entry_color_follow_default") },
    ...readingFonts
      .filter((font) => font.value !== "")
      .map((font) => ({
        value: font.value,
        label: t(`reading_font.${font.labelKey}`),
      })),
    ...localFonts.map((font) => ({ value: localFontValue(font.id), label: font.name })),
  ];

  const renderControl = (prop: RoleStyleKey) => {
    const def = defs[prop];
    const value = (roleStyle as Record<string, unknown>)[prop];
    const propLabel = t(`appearance_reading.role_prop_${prop}`);

    if (def.type === "color") {
      return (
        <EntryColorPicker
          value={typeof value === "string" ? value : ""}
          onChange={(hex) => setProp(prop, hex)}
          label={propLabel}
          followLabel={t("appearance_reading.entry_color_follow_default")}
          resetLabel={t("appearance_reading.entry_color_follow_default")}
        />
      );
    }

    if (def.type === "boolean") {
      return (
        <SegmentedControl
          className="shrink-0"
          value={value ? "on" : "off"}
          onValueChange={(next) => setProp(prop, next === "on")}
          options={[
            { value: "off", label: t("appearance_view.off") },
            { value: "on", label: t("appearance_view.on") },
          ]}
        />
      );
    }

    if (def.type === "enum") {
      const values = def.values ?? [];
      return (
        <SegmentedControl
          className="shrink-0"
          value={typeof value === "string" ? value : values[0] ?? ""}
          onValueChange={(next) => setProp(prop, next)}
          options={values.map((v) => ({
            value: v,
            label: t(`appearance_reading.role_enum_${prop}_${v}`),
          }))}
        />
      );
    }

    if (def.type === "fontFamily") {
      return (
        <Select
          className="w-44"
          ariaLabel={propLabel}
          placeholder={t("appearance_reading.role_select_font")}
          value={typeof value === "string" ? value : ""}
          onChange={(next) => setProp(prop, next)}
          options={fontFamilyOptions}
        />
      );
    }

    // number
    const digits = fractionDigits(def.step);
    return (
      <NumberField
        value={typeof value === "number" ? value : undefined}
        minValue={def.min}
        maxValue={def.max}
        step={def.step ?? 1}
        formatOptions={{
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }}
        onChange={(next) => {
          const num = Number(next);
          setProp(prop, Number.isFinite(num) ? num : undefined);
        }}
        className="w-40"
      >
        <Label className="sr-only">{propLabel}</Label>
        <NumberField.Group>
          <NumberField.DecrementButton>-</NumberField.DecrementButton>
          <NumberField.Input placeholder={t("appearance_reading.role_unset")} />
          <NumberField.IncrementButton>+</NumberField.IncrementButton>
        </NumberField.Group>
      </NumberField>
    );
  };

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

      <div className="divide-y divide-border/50 rounded-xl border border-border/60 px-2">
        {props.map((prop) => (
          <RolePropRow key={prop} label={t(`appearance_reading.role_prop_${prop}`)}>
            {renderControl(prop)}
          </RolePropRow>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t("appearance_reading.role_default_hint")}
        </p>
        <Button
          size="sm"
          variant="tertiary"
          isDisabled={!hasOverride}
          onPress={resetRole}
        >
          {t("appearance_reading.role_reset")}
        </Button>
      </div>
    </div>
  );
}
