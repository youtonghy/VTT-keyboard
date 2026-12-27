import { Check, Copy, ExternalLink, Mic } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useState } from "react";
import type { TFunction } from "i18next";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { EASE_OUT } from "@/lib/ease";
import {
  SettingsFieldRow,
  SettingsPageHeader,
  SettingsSection,
} from "./SettingsPrimitives";

export interface AboutAppInfo {
  name: string;
  version: string;
  buildDate: string;
  platform: string;
  arch: string;
}

interface AboutSettingsSectionProps {
  appInfo: AboutAppInfo | null;
  t: TFunction;
}

export function AboutSettingsSection({
  appInfo,
  t,
}: AboutSettingsSectionProps) {
  const id = useId();
  const reduce = useReducedMotion();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">(
    "idle",
  );

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  if (!appInfo) {
    return null;
  }

  const versionSummary = `${appInfo.name} v${appInfo.version} (${appInfo.platform}/${appInfo.arch}, ${appInfo.buildDate})`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(versionSummary);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  const transition = { duration: reduce ? 0 : 0.18, ease: EASE_OUT };

  return (
    <>
      <SettingsPageHeader
        title={t("about.title")}
        description={t("about.description")}
      />

      <SettingsSection>
        <div className="flex items-center gap-4 pb-2">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-full border border-border bg-muted/40 text-foreground">
            <Mic size={26} />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-medium text-foreground">
              {appInfo.name}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              v{appInfo.version} · {appInfo.platform} ({appInfo.arch})
            </p>
          </div>
        </div>

        <SettingsFieldRow
          label={t("about.version")}
          htmlFor={`${id}-version`}
          hint={
            <output aria-live="polite" className="block">
              {copyState === "copied"
                ? t("about.versionCopied")
                : copyState === "error"
                  ? t("about.copyFailed")
                  : t("about.versionHint")}
            </output>
          }
        >
          <Input
            id={`${id}-version`}
            readOnly
            value={versionSummary}
            className="w-full"
            classNames={{
              input: "font-mono text-xs text-muted-foreground",
            }}
            rightIcon={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("about.copyVersion")}
                title={t("about.copyVersion")}
                onClick={handleCopy}
                className="size-8 shrink-0 rounded-full"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={copyState === "copied" ? "copied" : "copy"}
                    initial={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
                    transition={transition}
                  >
                    {copyState === "copied" ? (
                      <Check size={15} />
                    ) : (
                      <Copy size={15} />
                    )}
                  </motion.span>
                </AnimatePresence>
              </Button>
            }
          />
        </SettingsFieldRow>
      </SettingsSection>

      <SettingsSection bordered>
        <dl className="max-w-2xl divide-y divide-border text-sm">
          {[
            { label: t("about.appName"), value: appInfo.name },
            { label: t("about.version"), value: appInfo.version },
            { label: t("about.buildDate"), value: appInfo.buildDate },
            { label: t("about.author"), value: "youtonghy" },
            {
              label: t("about.website"),
              value: (
                <a
                  href="https://vtt.tokisantike.net/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1"
                >
                  https://vtt.tokisantike.net/
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              ),
            },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="flex items-center justify-between gap-4 py-3.5"
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="m-0 min-w-0 truncate text-right font-medium text-foreground">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </SettingsSection>
    </>
  );
}
