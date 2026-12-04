import { useId, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check } from "lucide-react";
import { useDraftEdit } from "@/hooks/useDraftEdit";
import { cn } from "@/lib/utils";
import type { TextProcessingProvider } from "../types/settings";
import { inputClassName } from "./FormFields";

interface ModelComboboxProps {
  value: string;
  onChange: (value: string) => void;
  provider: TextProcessingProvider;
  apiBase: string;
  apiKey: string;
  loadingLabel: string;
}

/**
 * 文本模型输入框：聚焦时尝试从 API 基础地址拉取 /models 模型列表。
 * 拉取成功则展示可过滤的下拉选项（也支持手动输入）；失败则保持普通输入框。
 */
export function ModelCombobox({
  value,
  onChange,
  provider,
  apiBase,
  apiKey,
  loadingLabel,
}: ModelComboboxProps) {
  const id = useId();
  const draftEdit = useDraftEdit();
  const [models, setModels] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  // 仅缓存成功的拉取结果；失败后再次聚焦会重试（用户可能刚补好 Key）。
  const fetchedKeyRef = useRef<string | null>(null);
  const inflightRef = useRef(false);
  const requestIdRef = useRef(0);

  const fetchModels = async () => {
    const key = `${provider}|${apiBase}|${apiKey}`;
    if (inflightRef.current || fetchedKeyRef.current === key || !apiBase.trim()) {
      return;
    }
    inflightRef.current = true;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const list = await invoke<string[]>("list_text_models", {
        provider,
        apiBase,
        apiKey,
      });
      if (requestId !== requestIdRef.current) {
        return;
      }
      if (list.length > 0) {
        fetchedKeyRef.current = key;
        setModels(list);
        setOpen(true);
      }
    } catch {
      // 拉取失败就算了，保持手动输入。
    } finally {
      inflightRef.current = false;
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  const trimmedQuery = query.trim().toLowerCase();
  const filtered = trimmedQuery
    ? models.filter((model) => model.toLowerCase().includes(trimmedQuery))
    : models;
  const showList = open && filtered.length > 0;
  const showLoading = open && loading && models.length === 0;

  const selectModel = (model: string) => {
    onChange(model);
    draftEdit?.beginDeferredEdit();
    setOpen(false);
    setActiveIndex(-1);
    // 选中即视为一次编辑完成，直接提交保存。
    draftEdit?.commitDraft();
  };

  return (
    <div className="relative">
      <input
        id={id}
        className={inputClassName}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-listbox`}
        aria-autocomplete="list"
        value={value}
        onFocus={() => {
          setQuery("");
          setActiveIndex(-1);
          if (models.length > 0) {
            setOpen(true);
          }
          void fetchModels();
        }}
        onChange={(event) => {
          onChange(event.target.value);
          draftEdit?.beginDeferredEdit();
          setQuery(event.target.value);
          setActiveIndex(-1);
          if (models.length > 0) {
            setOpen(true);
          }
        }}
        onBlur={() => {
          setOpen(false);
          setActiveIndex(-1);
          draftEdit?.commitDraft();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            setActiveIndex(-1);
            return;
          }
          if (!showList) {
            return;
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((prev) => (prev + 1) % filtered.length);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((prev) => (prev <= 0 ? filtered.length - 1 : prev - 1));
          } else if (event.key === "Enter" && activeIndex >= 0) {
            event.preventDefault();
            selectModel(filtered[activeIndex]);
          }
        }}
      />
      {showLoading ? (
        <div className="absolute z-50 mt-1 w-full rounded-2xl border border-border-strong/50 bg-background px-4 py-2.5 text-muted-foreground text-sm shadow-lg backdrop-blur-xl">
          {loadingLabel}
        </div>
      ) : null}
      {showList ? (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-2xl border border-border-strong/50 bg-background p-1.5 shadow-lg backdrop-blur-xl"
        >
          {filtered.map((model, index) => (
            <li key={model} role="option" aria-selected={model === value}>
              <button
                type="button"
                // 保持输入框焦点，避免 blur 先关闭下拉导致点击失效。
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectModel(model)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-primary/5",
                  index === activeIndex && "bg-primary/5"
                )}
              >
                <span className="min-w-0 truncate">{model}</span>
                {model === value ? (
                  <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}