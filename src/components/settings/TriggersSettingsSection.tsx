import { ArrowDown, ArrowUp, Plus, Trash2, Zap } from "lucide-react";
import { useState } from "react";
import type { TFunction } from "i18next";
import { Button } from "@/components/motion/button";
import { cn } from "@/lib/utils";
import { Field, InputField, ToggleField } from "../FormFields";
import { PromptTemplateEditor } from "../PromptTemplateEditor";
import { TagInput } from "../TagInput";
import { Tooltip } from "../Tooltip";
import {
  SettingsExpandableRow,
  SettingsPageHeader,
  SettingsSection,
} from "./SettingsPrimitives";
import type { Settings, TriggerCard } from "../../types/settings";
import { describeTriggerCard } from "../../utils/settingsNavigation";
import { isTriggerUsingContext } from "../../utils/smartContext";

interface TriggersSettingsSectionProps {
  draft: Settings;
  isMacOS: boolean;
  t: TFunction;
  onAddTrigger: () => string;
  onUpdateTrigger: (
    id: string,
    updater: (card: TriggerCard) => TriggerCard,
  ) => void;
  onMoveTrigger: (from: number, to: number) => void;
  onRemoveTrigger: (id: string) => void;
}

export function TriggersSettingsSection({
  draft,
  isMacOS,
  t,
  onAddTrigger,
  onUpdateTrigger,
  onMoveTrigger,
  onRemoveTrigger,
}: TriggersSettingsSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleAdd = () => {
    const newId = onAddTrigger();
    setExpandedId(newId);
  };

  return (
    <>
      <SettingsPageHeader
        title={t("triggers.title")}
        description={t("triggers.description")}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={handleAdd}
            className="h-9 px-3.5 text-xs"
          >
            <Plus size={15} />
            {t("triggers.add")}
          </Button>
        }
      />

      <SettingsSection>
        <div className="divide-y divide-border">
          {draft.triggers.map((card, index) => {
            const meta = describeTriggerCard(card, isMacOS);
            const summary = !meta.keyword
              ? t("triggers.summaryEmptyKeyword")
              : meta.autoApply
                ? t("triggers.summaryAuto", { keyword: meta.keyword })
                : t("triggers.summaryKeyword", {
                    keyword: meta.keyword,
                    count: meta.variableCount,
                  });

            return (
              <div
                key={card.id}
                className={cn(index === 0 ? "pb-6" : "py-6")}
              >
                <SettingsExpandableRow
                  icon={Zap}
                  title={card.title || t("triggers.newTitle")}
                  description={summary}
                  expanded={expandedId === card.id}
                  onToggle={() =>
                    setExpandedId((prev) => (prev === card.id ? null : card.id))
                  }
                  actionLabel={t("triggers.edit")}
                  closeLabel={t("triggers.close")}
                  badge={
                    <>
                      {!meta.enabled ? (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {t("triggers.statusDisabled")}
                        </span>
                      ) : null}
                      {meta.enabled && meta.autoApply ? (
                        <span className="rounded-full bg-accent/12 px-2 py-0.5 text-[11px] font-medium text-accent">
                          {t("triggers.statusAuto")}
                        </span>
                      ) : null}
                      {meta.enabled && meta.useContext ? (
                        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {t("triggers.statusContext")}
                        </span>
                      ) : null}
                    </>
                  }
                  extraActions={
                    <div className="flex items-center gap-1">
                      <Tooltip content={t("triggers.moveUp")}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("triggers.moveUp")}
                          onClick={() => onMoveTrigger(index, index - 1)}
                          disabled={index === 0}
                        >
                          <ArrowUp size={15} />
                        </Button>
                      </Tooltip>
                      <Tooltip content={t("triggers.moveDown")}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("triggers.moveDown")}
                          onClick={() => onMoveTrigger(index, index + 1)}
                          disabled={index === draft.triggers.length - 1}
                        >
                          <ArrowDown size={15} />
                        </Button>
                      </Tooltip>
                      <Tooltip content={t("triggers.remove")}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("triggers.remove")}
                          onClick={() => {
                            if (expandedId === card.id) setExpandedId(null);
                            onRemoveTrigger(card.id);
                          }}
                          disabled={card.locked}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 size={15} />
                        </Button>
                      </Tooltip>
                    </div>
                  }
                >
                  <InputField
                    label={t("triggers.title")}
                    value={card.title}
                    onChange={(value) =>
                      onUpdateTrigger(card.id, (prev) => ({
                        ...prev,
                        title: value,
                      }))
                    }
                  />
                  <ToggleField
                    label={t("triggers.enabled")}
                    isSelected={card.enabled}
                    onChange={(value) =>
                      onUpdateTrigger(card.id, (prev) => ({
                        ...prev,
                        enabled: value,
                      }))
                    }
                  />
                  <ToggleField
                    label={t("triggers.autoApply")}
                    isSelected={card.autoApply}
                    onChange={(value) =>
                      onUpdateTrigger(card.id, (prev) => ({
                        ...prev,
                        autoApply: value,
                      }))
                    }
                  />
                  {isMacOS ? (
                    <ToggleField
                      label={t("triggers.useContext")}
                      description={t("triggers.useContextHint")}
                      isSelected={isTriggerUsingContext(card)}
                      onChange={(value) =>
                        onUpdateTrigger(card.id, (prev) => ({
                          ...prev,
                          useContext: value,
                        }))
                      }
                    />
                  ) : null}
                  <InputField
                    label={t("triggers.keyword")}
                    value={card.keyword}
                    onChange={(value) =>
                      onUpdateTrigger(card.id, (prev) => ({
                        ...prev,
                        keyword: value,
                      }))
                    }
                  />
                  <Field label={t("triggers.variables")}>
                    <TagInput
                      values={card.variables}
                      placeholder={t("triggers.variablesPlaceholder")}
                      onCommit={(nextValues) =>
                        onUpdateTrigger(card.id, (prev) => ({
                          ...prev,
                          variables: nextValues,
                        }))
                      }
                    />
                  </Field>
                  <Field label={t("triggers.promptTemplate")}>
                    <PromptTemplateEditor
                      value={card.promptTemplate}
                      showContextPlaceholder={
                        isMacOS && isTriggerUsingContext(card)
                      }
                      onChange={(value) =>
                        onUpdateTrigger(card.id, (prev) => ({
                          ...prev,
                          promptTemplate: value,
                        }))
                      }
                    />
                  </Field>
                </SettingsExpandableRow>
              </div>
            );
          })}
        </div>
      </SettingsSection>
    </>
  );
}
