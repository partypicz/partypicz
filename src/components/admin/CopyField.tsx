"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { useT } from "@/components/I18nProvider";
import { Button, buttonClass } from "@/components/ui";
import { copyText } from "@/lib/client/copy";

/**
 * `label` replaces the raw value with a short name (the value is still what gets
 * copied); `openHref` adds an Open button that opens the link in a new tab.
 */
export function CopyField({ value, label, openLabel, openHref }: { value: string; label?: string; openLabel?: string; openHref?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg bg-canvas p-1.5 pl-3 ring-1 ring-line">
      {label ? <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span> : <code className="min-w-0 flex-1 truncate font-sans text-sm text-ink-soft">{value}</code>}
      {openHref && (
        <a href={openHref} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
          <ExternalLink className="size-4" aria-hidden />
          {openLabel}
        </a>
      )}
      <Button
        size="sm"
        variant="secondary"
        onClick={async () => {
          await copyText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copied ? t("common.copied") : t("common.copy")}
      </Button>
    </div>
  );
}
