import { History, Trash2 } from "lucide-react";
import type { TFunction } from "i18next";
import { Button } from "@/components/motion/button";
import { cn } from "@/lib/utils";
import {
  SettingsPageHeader,
  SettingsSection,
  SettingsToggleRow,
} from "./SettingsPrimitives";
import type { TranscriptionHistoryItem } from "../../types/history";
import type { Settings } from "../../types/settings";

const HISTORY_PREVIEW_MAX_CHARS = 50;

const formatHistoryTime = (timestampMs: number) => {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return "--:-- --/--";
  }
  const value = new Date(timestampMs);
  if (Number.isNaN(value.getTime())) {
    return "--:-- --/--";
  }
  const hour = String(value.getHours()).padStart(2, "0");
  const minute = String(value.getMinutes()).padStart(2, "0");
  return `${hour}:${minute} ${value.getDate()}/${value.getMonth() + 1}`;
};

const buildHistoryPreview = (
  text: string,
  maxChars: number,
  ellipsis: string,
) => {
  const chars = Array.from(text);
  if (chars.length <= maxChars) {
    return {
      preview: text,
      truncated: false,
    };
  }
  return {
    preview: `${chars.slice(0, maxChars).join("")}${ellipsis}`,
    truncated: true,
  };
};

interface HistorySettingsSectionProps {
  draft: Settings;
  loading: boolean;
  items: TranscriptionHistoryItem[];
  t: TFunction;
  updateDraft: (updater: (prev: Settings) => Settings) => void;
  onSelectItem: (item: TranscriptionHistoryItem) => void;
  onClearHistory: () => void;
}

export function HistorySettingsSection({
  draft,
  loading,
  items,
  t,
  updateDraft,
  onSelectItem,
  onClearHistory,
}: HistorySettingsSectionProps) {
  return (
    <>
      <SettingsPageHeader
        title={t("history.title")}
        description={t("history.description")}
        actions={
          <Button
            type="button"
            variant="danger"
            onClick={onClearHistory}
            disabled={items.length === 0}
            className="h-9 px-3.5 text-xs"
          >
            <Trash2 size={14} />
            {t("history.clear")}
          </Button>
        }
      />

      <SettingsSection>
        <SettingsToggleRow
          icon={History}
          title={t("history.enabled")}
          description={t("history.description")}
          checked={draft.history.enabled}
          onCheckedChange={(value) =>
            updateDraft((prev) => ({
              ...prev,
              history: { ...prev.history, enabled: value },
            }))
          }
        />
      </SettingsSection>

      <SettingsSection bordered>
        {loading ? (
          <div className="rounded-2xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
            {t("history.loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
            {t("history.empty")}
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
            {items.map((item) => {
              const isFailed = item.status === "failed";
              const isKeywordTriggered = !isFailed && item.triggeredByKeyword;
              const mainText = isFailed
                ? t("history.failed")
                : isKeywordTriggered
                  ? item.finalText || t("history.emptyText")
                  : item.transcriptionText || t("history.emptyText");
              const { preview, truncated } = buildHistoryPreview(
                mainText,
                HISTORY_PREVIEW_MAX_CHARS,
                t("history.previewEllipsis"),
              );

              return (
                <button
                  key={item.id}
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                  onClick={() => onSelectItem(item)}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      isFailed
                        ? "bg-destructive"
                        : isKeywordTriggered
                          ? "bg-accent"
                          : "bg-border-strong",
                    )}
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-sm",
                      isFailed && "text-destructive",
                    )}
                    title={truncated ? mainText : undefined}
                  >
                    {preview}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {formatHistoryTime(item.timestampMs)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </SettingsSection>
    </>
  );
}
