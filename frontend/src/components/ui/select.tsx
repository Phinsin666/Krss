import type { ComponentProps } from "react";
import { Header, ListBox, ListBoxItem, Select as HeroSelect } from "@heroui/react";
import { cn } from "@/lib/utils";

/**
 * 下拉选择器 —— 直接用 HeroUI v3 的 Select（react-aria 引擎）。
 *
 * 为什么不再手搓 <select>：项目铁律是「界面一律走 HeroUI v3 与 Nextflux 既有实现」，
 * 而原生 select 没有样式、没有弹层动效、键盘/触摸行为也不统一。这里只做一层薄包装：
 *   - 值契约保持 string（空串 = 未选择；选项里有空串项时用哨兵 key 让它真正选中并显示名称，
 *     没有空串项时翻成 null 交给 react-aria 显示 placeholder）
 *   - 选项是 {value, label} 数组，调用方不用关心 ListBoxItem 的 id/key 约定
 * 样式留白：不改 HeroUI 的 token 与动效，只允许调用方补宽度/对齐（className）。
 */
export interface SelectOption {
  value: string;
  label: string;
  /** 选项右侧的次要说明（例如命中数），可选 */
  hint?: string;
  /** 该选项不可选（例如「第一版不支持」的 SSE 传输）：照常显示并注明原因，别偷偷藏起来 */
  disabled?: boolean;
}

/**
 * 分组选项：组标题不可选，只用来给一长串选项分段（例如正文外观的 13 个角色）。
 * `id` 缺省时退化成 `label`：**同一组**里的 label 必须唯一，否则 Section 的 id 会撞车；
 * 给 `id` 就能把「集合标识」与「展示文案」分开（文案随语言变、id 不变）。
 */
export interface SelectSection {
  label: string;
  /** 稳定标识（可选）；不给时用 label */
  id?: string;
  options: SelectOption[];
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  /**
   * 多选模式：给了 selectionMode="multiple" 就改用 values / onValuesChange
   *（HeroUI 的 Select 原生支持多选，这里只是把「Set<string> ↔ string[]」这层转换包进来）。
   * 用途：规则/视图的范围里「订阅」可以多选（用户 11-16）。
   */
  selectionMode?: "single" | "multiple";
  values?: string[];
  onValuesChange?: (values: string[]) => void;
  /** 平铺选项；与 sections 二选一（都不给会渲染成空下拉，编译期拦不住，别这么用） */
  options?: SelectOption[];
  /** 分组选项；与 options 二选一 */
  sections?: SelectSection[];
  placeholder?: string;
  disabled?: boolean;
  /** 无障碍名（下拉本身没有可见 label 时必须给） */
  ariaLabel?: string;
  className?: string;
}

/**
 * `options` / `sections` 恰好给一个：
 * 两个都可缺省时，「一个都没传」会静默渲染空下拉而不报错，所以这里用判别联合把误用提到编译期。
 */
type SelectItemsProps =
  | { options: SelectOption[]; sections?: never }
  | { sections: SelectSection[]; options?: never };

export type SelectComponentProps = Omit<SelectProps, "options" | "sections"> &
  SelectItemsProps;

export function Select(props: SelectComponentProps) {
  const {
    value,
    onChange,
    options,
    sections,
    placeholder,
    disabled = false,
    ariaLabel,
    className,
    selectionMode = "single",
    values,
    onValuesChange,
  } = props as Omit<SelectProps, "options" | "sections"> & {
    options?: SelectOption[];
    sections?: SelectSection[];
  };
  const multiple = selectionMode === "multiple";
  /**
   * 空串选项的哨兵 key。
   *
   * 值契约里空串 = 未选择（如字体「跟随主题」），react-aria 拿到 null 会显示 placeholder，
   * 于是「跟随主题」这一项永远选不中、下拉框写着「选择字体」——用户看不出当前用的是哪套字体。
   * 只要选项里确实有 value === "" 的项，就把它换成这个哨兵交给 react-aria 选中，
   * 选中后再换回空串，调用方的值契约不变；没有空串选项的下拉仍走 null + placeholder。
   */
  const EMPTY_KEY = "__krss_select_empty__";
  const allOptions = sections ? sections.flatMap((section) => section.options) : (options ?? []);
  const hasEmptyOption = allOptions.some((option) => option.value === "");
  const keyOf = (optionValue: string) =>
    hasEmptyOption && optionValue === "" ? EMPTY_KEY : optionValue;
  const valueOf = (key: string) => (key === EMPTY_KEY ? "" : key);

  const renderOption = (option: SelectOption) => (
    <ListBoxItem
      key={keyOf(option.value)}
      id={keyOf(option.value)}
      textValue={option.label}
      isDisabled={option.disabled}
    >
      <span className="flex w-full items-center justify-between gap-3">
        <span className="truncate">{option.label}</span>
        {option.hint ? (
          <span className="shrink-0 text-xs text-muted-foreground">{option.hint}</span>
        ) : null}
      </span>
    </ListBoxItem>
  );

  /**
   * 多选的 props 要显式补一次类型：HeroUI 的 SelectRootProps 只带出了 `selectedKey`，
   * 而它内部直接包的是 react-aria-components 的 Select（运行时支持 `selectionMode` / `selectedKeys`，实测多选可用）。
   */
  const selectionProps = (multiple
    ? {
        selectionMode: "multiple" as const,
        selectedKeys: new Set((values ?? []).map(keyOf)),
      }
    : {
        selectionMode: "single" as const,
        selectedKey: value === "" ? (hasEmptyOption ? EMPTY_KEY : null) : value,
      }) as ComponentProps<typeof HeroSelect>;
  return (
    <HeroSelect
      {...selectionProps}
      aria-label={ariaLabel}
      placeholder={placeholder}
      isDisabled={disabled}
      onSelectionChange={(keys) => {
        // HeroUI 这里沿用了单选 typing（Key | null），多选时运行时给的是 Set —— 按实际形状分派
        const raw: unknown = keys;
        if (multiple) {
          if (raw === "all") {
            onValuesChange?.(allOptions.map((option) => option.value));
            return;
          }
          onValuesChange?.(raw instanceof Set ? [...raw].map(String).map(valueOf) : []);
          return;
        }
        const key = raw === "all" ? null : (raw as string | null);
        onChange(key === null ? "" : valueOf(String(key)));
      }}
      className={cn("w-full", className)}
    >
      <HeroSelect.Trigger className="w-full">
        <HeroSelect.Value className="truncate" />
        <HeroSelect.Indicator />
      </HeroSelect.Trigger>
      <HeroSelect.Popover>
        <ListBox>
          {sections
            ? sections.map((section) => (
                <ListBox.Section
                  key={section.id ?? section.label}
                  id={section.id ?? section.label}
                >
                  <Header>{section.label}</Header>
                  {section.options.map(renderOption)}
                </ListBox.Section>
              ))
            : (options ?? []).map(renderOption)}
        </ListBox>
      </HeroSelect.Popover>
    </HeroSelect>
  );
}
