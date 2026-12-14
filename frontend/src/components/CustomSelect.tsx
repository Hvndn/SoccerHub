"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface CustomSelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  dotColor?: string;
  disabled?: boolean;
  group?: string;
}

export interface CustomSelectProps {
  id?: string;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  "aria-label"?: string;
  children?: React.ReactNode;
  options?: CustomSelectOption[];
  placeholder?: string;
}

function extractText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function collectOptions(children: React.ReactNode, groupLabel?: string): CustomSelectOption[] {
  const result: CustomSelectOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!child || !React.isValidElement<any>(child)) return;
    if (child.type === React.Fragment) {
      result.push(...collectOptions(child.props.children, groupLabel));
      return;
    }
    if (child.type === "optgroup") {
      result.push(...collectOptions(child.props.children, child.props.label));
      return;
    }
    if (child.type === "option") {
      const label = extractText(child.props.children).trim();
      const rawVal = child.props.value !== undefined ? String(child.props.value) : label;
      result.push({
        value: rawVal,
        label: label || rawVal,
        description: child.props["data-description"] ? String(child.props["data-description"]) : undefined,
        badge: child.props["data-badge"] ? String(child.props["data-badge"]) : undefined,
        dotColor: child.props["data-dot"] ? String(child.props["data-dot"]) : undefined,
        disabled: Boolean(child.props.disabled),
        group: groupLabel,
      });
    }
  });
  return result;
}

export default function CustomSelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  disabled = false,
  className = "",
  style,
  title,
  "aria-label": ariaLabel,
  children,
  options: propOptions,
  placeholder,
}: CustomSelectProps) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const parsedOptions = useMemo(() => {
    if (propOptions && propOptions.length > 0) return propOptions;
    return collectOptions(children);
  }, [propOptions, children]);

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return parsedOptions[0]?.value ?? "";
  });

  const currentValue = isControlled ? String(value) : internalValue;
  const selectedOption = parsedOptions.find((o) => o.value === currentValue);
  const displayLabel = selectedOption?.label || placeholder || parsedOptions[0]?.label || "";

  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pendingValue, setPendingValue] = useState<string | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxWidth: number;
    placeAbove: boolean;
  }>({ top: 0, left: 0, width: 200, maxWidth: 360, placeAbove: false });

  const hasRichOptions = parsedOptions.some(
    (o) => Boolean(o.description) || Boolean(o.badge) || o.label.length > 22
  );

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const menuMaxH = 290;
    const placeAbove = spaceBelow < menuMaxH && rect.top > spaceBelow;
    const minWidth = Math.max(rect.width, hasRichOptions ? 265 : 180);
    const maxWidth = Math.min(360, window.innerWidth - 16);
    const estWidth = Math.min(minWidth, maxWidth);
    const maxLeft = Math.max(8, window.innerWidth - estWidth - 8);
    setCoords({
      top: placeAbove ? rect.top - 6 : rect.bottom + 6,
      left: Math.min(Math.max(8, rect.left), maxLeft),
      width: minWidth,
      maxWidth,
      placeAbove,
    });
  };

  useEffect(() => {
    if (!open) {
      setVisible(false);
      return;
    }
    updatePosition();
    const raf = requestAnimationFrame(() => setVisible(true));

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
    };
  }, [open]);

  const handleSelect = (opt: CustomSelectOption) => {
    if (opt.disabled) return;
    setPendingValue(opt.value);

    setTimeout(() => {
      if (!isControlled) setInternalValue(opt.value);
      if (onChange) {
        const syntheticEvent = {
          target: { value: opt.value, name: name ?? "", id: selectId },
          currentTarget: { value: opt.value, name: name ?? "", id: selectId },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      setPendingValue(null);
      setOpen(false);
    }, 140);
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel || title || displayLabel}
        title={title}
        disabled={disabled}
        style={style}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`flex items-center justify-between gap-2 text-left transition-colors duration-200 active:scale-[0.985] disabled:opacity-60 disabled:cursor-not-allowed ${
          className || "w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-[13px] font-semibold text-slate-800"
        }`}
      >
        <span className="truncate flex-1">{displayLabel}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open ? "rotate-180 text-[#0369a1]" : ""
          }`}
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-labelledby={selectId}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              minWidth: coords.width,
              maxWidth: coords.maxWidth,
              width: hasRichOptions ? "max-content" : coords.width,
              transform: coords.placeAbove
                ? visible
                  ? "translate3d(0, -100%, 0) scale(1)"
                  : "translate3d(0, calc(-100% + 6px), 0) scale(0.97)"
                : visible
                  ? "translate3d(0, 0, 0) scale(1)"
                  : "translate3d(0, -6px, 0) scale(0.97)",
              opacity: visible ? 1 : 0,
              transformOrigin: coords.placeAbove ? "bottom center" : "top center",
              transition:
                "opacity 340ms cubic-bezier(0.22, 1, 0.36, 1), transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
            className="z-[9999] max-h-[290px] overflow-y-auto rounded-2xl bg-white border border-slate-200/95 shadow-2xl p-1.5 space-y-0.5"
          >
            {parsedOptions.length === 0 ? (
              <div className="px-3 py-2 text-[13px] text-slate-400">Không có lựa chọn</div>
            ) : (
              parsedOptions.map((opt, idx) => {
                const isSelected = (pendingValue ?? currentValue) === opt.value;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onClick={() => handleSelect(opt)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-[13px] text-left transition-colors duration-150 cursor-pointer ${
                      opt.disabled
                        ? "text-slate-300 cursor-not-allowed"
                        : isSelected
                          ? "bg-sky-50 text-[#0369a1]"
                          : "text-slate-700 hover:bg-slate-100/90 hover:text-slate-900"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {opt.dotColor && (
                        <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${opt.dotColor}`} />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className={`block leading-snug ${isSelected ? "font-bold" : "font-semibold"}`}>
                          {opt.label}
                        </span>
                        {opt.description && (
                          <span className={`block text-[13px] leading-snug mt-0.5 ${isSelected ? "text-sky-700/80" : "text-slate-500"}`}>
                            {opt.description}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[13px] font-semibold ${
                            isSelected
                              ? "bg-sky-100 text-[#0369a1]"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && <Check className="w-4 h-4 shrink-0 text-[#0369a1]" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
}
