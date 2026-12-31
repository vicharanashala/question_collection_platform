import { Fragment, useEffect, useRef, useState } from "react";
import {
  FileText,
  Info,
  List,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface ReadableLegalSection {
  id: string;
  order?: number;
  title: string;
  body: string;
}

const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

/**
 * Renders inline **bold** segments and clickable email links safely as React nodes.
 */
function renderInline(text: string): React.ReactNode {
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(part)) {
      return (
        <a
          key={idx}
          href={`mailto:${part}`}
          className="font-medium text-emerald-700 underline decoration-emerald-500/40 underline-offset-2 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
        >
          {part}
        </a>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

/**
 * Renders a bullet or sub-clause item, auto-bolding a leading "Label —" or "Label:" prefix
 * so legal enumerations read like a formally typeset policy document.
 */
function renderClauseText(raw: string): React.ReactNode {
  const trimmed = raw.trim().replace(/[;\s]+$/, "");
  // If the author already used explicit **bold**, respect it directly.
  if (trimmed.includes("**")) {
    return renderInline(trimmed);
  }
  // Auto-highlight lead-in title before an em-dash ("Label — description") or colon ("Label: description").
  const leadMatch = trimmed.match(/^([^—:\n]{2,64})(\s+—\s+|:\s+)([\s\S]+)$/);
  if (leadMatch) {
    const [, lead, sep, rest] = leadMatch;
    return (
      <>
        <strong className="font-semibold text-foreground">
          {lead.trim()}
          {sep.includes(":") ? ":" : " —"}
        </strong>{" "}
        {renderInline(rest)}
      </>
    );
  }
  return renderInline(trimmed);
}

/**
 * Attempts to split a dense inline-enumerated legal paragraph such as:
 * "Depending on features, we collect: (a) Foo — bar; (b) Baz — qux; and (c) ..."
 * or "As a Data Principal, you have the right to: (1) Access ...; (2) Correct ..."
 * into a clean lead-in sentence plus structured sub-clauses.
 */
function parseInlineEnumeratedBlock(block: string): {
  intro: string;
  items: Array<{ marker: string; text: string }>;
  outro: string;
} | null {
  // Look for at least two markers like "(a) ... (b) ..." or "(1) ... (2) ..."
  const letterRe = /\(([a-z])\)\s+/g;
  const numRe = /\((\d+)\)\s+/g;

  const findMatches = (re: RegExp) => {
    const matches: Array<{ index: number; end: number; marker: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(block)) !== null) {
      matches.push({ index: m.index, end: m.index + m[0].length, marker: `(${m[1]})` });
    }
    return matches;
  };

  const letterMatches = findMatches(letterRe);
  const numMatches = findMatches(numRe);
  const matches =
    letterMatches.length >= 2 && letterMatches[0].marker === "(a)"
      ? letterMatches
      : numMatches.length >= 2 && numMatches[0].marker === "(1)"
        ? numMatches
        : null;

  if (!matches) return null;

  const intro = block.slice(0, matches[0].index).trim();
  const items: Array<{ marker: string; text: string }> = [];
  let outro = "";

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].end;
    const end = i + 1 < matches.length ? matches[i + 1].index : block.length;
    let segment = block.slice(start, end).trim();

    // Strip trailing "; and" / "; or" / ";" between items
    if (i < matches.length - 1) {
      segment = segment.replace(/;?\s*(?:and|or)?\s*$/i, "").trim();
    } else {
      // On the last item, if there is a separate follow-up sentence after a period, keep it as outro
      const sentenceSplit = segment.match(/^([\s\S]*?\.)\s+([A-Z][\s\S]+)$/);
      if (sentenceSplit && sentenceSplit[2].length > 35) {
        segment = sentenceSplit[1].trim();
        outro = sentenceSplit[2].trim();
      }
    }

    items.push({ marker: matches[i].marker, text: segment });
  }

  return { intro, items, outro };
}

/**
 * Formats legal section body text into readable paragraphs, bullet lists,
 * and indented sub-clauses (supporting both explicit markdown bullets and
 * dense inline (a)/(b) or (1)/(2) legal enumerations).
 */
export function LegalRichBody({
  body,
  className,
  size = "md",
}: {
  body: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const textClass =
    size === "sm"
      ? "text-xs sm:text-[13px] leading-6 text-text-secondary"
      : "text-[13.5px] sm:text-sm leading-7 text-text-secondary";

  const blocks = body
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className={cn("space-y-3.5", className)}>
      {blocks.map((block, blockIdx) => {
        const lines = block
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);

        // Explicit bulleted list block (all lines or trailing lines start with -, *, or •)
        const bulletStartIdx = lines.findIndex((l) => /^([-*•])\s+/.test(l));
        if (bulletStartIdx !== -1) {
          const leadLines = lines.slice(0, bulletStartIdx);
          const bulletLines = lines.slice(bulletStartIdx);
          return (
            <div key={blockIdx} className="space-y-2.5">
              {leadLines.length > 0 && (
                <p className={textClass}>{renderInline(leadLines.join(" "))}</p>
              )}
              <ul className="space-y-2 pl-1">
                {bulletLines.map((line, i) => {
                  const content = line.replace(/^([-*•])\s+/, "");
                  return (
                    <li key={i} className={cn("flex items-start gap-2.5", textClass)}>
                      <span
                        aria-hidden="true"
                        className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600/80 dark:bg-emerald-400/80"
                      />
                      <span className="min-w-0 flex-1">{renderClauseText(content)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        }

        // Inline enumerated legal clauses like "(a) ...; (b) ..." or "(1) ...; (2) ..."
        const joined = lines.join(" ");
        const enumerated = parseInlineEnumeratedBlock(joined);
        if (enumerated) {
          return (
            <div key={blockIdx} className="space-y-2.5">
              {enumerated.intro && (
                <p className={textClass}>{renderInline(enumerated.intro)}</p>
              )}
              <ol className="space-y-2 pl-1 sm:pl-2">
                {enumerated.items.map((item, i) => (
                  <li key={i} className={cn("flex items-start gap-2.5", textClass)}>
                    <span className="mt-0.5 min-w-[1.6rem] shrink-0 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {item.marker}
                    </span>
                    <span className="min-w-0 flex-1">
                      {renderClauseText(item.text)}
                    </span>
                  </li>
                ))}
              </ol>
              {enumerated.outro && (
                <p className={textClass}>{renderInline(enumerated.outro)}</p>
              )}
            </div>
          );
        }

        // Semicolon-separated list after a colon (e.g. "We process personal data ...: item 1; item 2; item 3.")
        const colonIdx = joined.indexOf(":");
        if (colonIdx > 25 && colonIdx < 160) {
          const afterColon = joined.slice(colonIdx + 1).trim();
          const semiParts = afterColon
            .split(/;\s+/)
            .map((p) => p.replace(/^and\s+/i, "").trim())
            .filter(Boolean);
          if (semiParts.length >= 4) {
            const lead = joined.slice(0, colonIdx + 1).trim();
            return (
              <div key={blockIdx} className="space-y-2.5">
                <p className={textClass}>{renderInline(lead)}</p>
                <ul className="space-y-1.5 pl-1 sm:pl-2">
                  {semiParts.map((part, i) => (
                    <li key={i} className={cn("flex items-start gap-2.5", textClass)}>
                      <span
                        aria-hidden="true"
                        className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600/80 dark:bg-emerald-400/80"
                      />
                      <span className="min-w-0 flex-1">
                        {renderInline(
                          part.charAt(0).toUpperCase() + part.slice(1).replace(/\.$/, "") + ".",
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }
        }

        return (
          <p key={blockIdx} className={textClass}>
            {renderInline(joined)}
          </p>
        );
      })}
    </div>
  );
}

interface LegalDocumentReaderProps {
  type: "terms" | "privacy";
  title: string;
  version?: string | null;
  effectiveDateLabel?: string | null;
  summaryOfChanges?: string | null;
  summaryVariant?: "info" | "changes";
  sections: ReadableLegalSection[];
  showToc?: boolean;
  showMasthead?: boolean;
  className?: string;
}

/**
 * Full formal legal-document reader with optional desktop Table of Contents sidebar,
 * masthead metadata banner, numbered clause typography, and structured body rendering.
 */
export function LegalDocumentReader({
  type,
  title,
  version,
  effectiveDateLabel,
  summaryOfChanges,
  summaryVariant = "info",
  sections,
  showToc = true,
  showMasthead = true,
  className,
}: LegalDocumentReaderProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const [activeSectionId, setActiveSectionId] = useState<string>(
    sections[0]?.id ?? "1",
  );

  useEffect(() => {
    setActiveSectionId(sections[0]?.id ?? "1");
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [type, version, sections.length]);

  const scrollToSection = (id: string) => {
    setActiveSectionId(id);
    const target = sectionRefs.current[id];
    const container = scrollContainerRef.current;
    if (target && container) {
      const top = target.offsetTop - 24;
      container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  };

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const scrollPos = container.scrollTop + 96;
    let current = sections[0]?.id ?? "1";
    for (const s of sections) {
      const el = sectionRefs.current[s.id];
      if (el && el.offsetTop <= scrollPos) {
        current = s.id;
      }
    }
    setActiveSectionId(current);
  };

  const Icon = type === "terms" ? FileText : ShieldCheck;

  return (
    <div className={cn("flex min-h-0 flex-1 overflow-hidden", className)}>
      {/* Desktop Table of Contents */}
      {showToc && sections.length > 1 && (
        <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col border-r border-border-subtle bg-surface-variant/20">
          <div className="flex items-center gap-2 border-b border-border-subtle px-4 py-3">
            <List className="h-3.5 w-3.5 text-text-tertiary" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
              Table of Contents
            </span>
          </div>
          <nav
            aria-label="Document sections"
            className="flex-1 space-y-0.5 overflow-y-auto p-2.5"
          >
            {sections.map((section, idx) => {
              const num = section.order ?? idx + 1;
              const isActive = activeSectionId === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => scrollToSection(section.id)}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors",
                    isActive
                      ? "bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "text-text-secondary hover:bg-surface-variant/60 hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 font-mono text-[11px] shrink-0",
                      isActive
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-text-tertiary",
                    )}
                  >
                    {String(num).padStart(2, "0")}.
                  </span>
                  <span className="line-clamp-2 leading-snug">{section.title}</span>
                </button>
              );
            })}
          </nav>
        </aside>
      )}

      {/* Main Document Reading Pane */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative min-h-0 flex-1 overflow-y-auto scroll-smooth"
      >
        <article className="mx-auto max-w-3xl px-5 py-6 sm:px-9 sm:py-8">
          {showMasthead && (
            <header className="mb-7 rounded-xl border border-border-subtle bg-surface-variant/25 p-5 sm:p-6">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    ANNAM.AI Foundation · AnnaDatha Platform
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold tracking-tight text-foreground sm:text-xl">
                    {title}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                    {version && (
                      <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                        Version {version}
                      </span>
                    )}
                    {effectiveDateLabel && (
                      <span>Effective {effectiveDateLabel}</span>
                    )}
                    <span>·</span>
                    <span>{sections.length} Clauses</span>
                  </div>
                </div>
              </div>
            </header>
          )}

          {summaryOfChanges && (
            <div
              className={cn(
                "mb-7 rounded-xl border p-4",
                summaryVariant === "changes"
                  ? "border-amber-200 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/30"
                  : "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/25",
              )}
            >
              <div className="flex items-start gap-2.5">
                <Info
                  className={cn(
                    "mt-0.5 h-4 w-4 shrink-0",
                    summaryVariant === "changes"
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-emerald-700 dark:text-emerald-400",
                  )}
                />
                <div className="min-w-0">
                  <p
                    className={cn(
                      "text-xs font-semibold uppercase tracking-wide",
                      summaryVariant === "changes"
                        ? "text-amber-900 dark:text-amber-200"
                        : "text-emerald-900 dark:text-emerald-200",
                    )}
                  >
                    {summaryVariant === "changes"
                      ? "What's Changed in This Version"
                      : "Version Summary"}
                  </p>
                  <p
                    className={cn(
                      "mt-1 whitespace-pre-line text-xs sm:text-[13px] leading-relaxed",
                      summaryVariant === "changes"
                        ? "text-amber-900/90 dark:text-amber-200/90"
                        : "text-emerald-900/90 dark:text-emerald-200/90",
                    )}
                  >
                    {summaryOfChanges}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Clauses */}
          <div className="divide-y divide-border-subtle">
            {sections.map((section, idx) => {
              const num = section.order ?? idx + 1;
              return (
                <section
                  key={section.id}
                  ref={(el) => {
                    sectionRefs.current[section.id] = el;
                  }}
                  className="py-6 first:pt-0 last:pb-2"
                >
                  <div className="mb-3 flex items-baseline gap-3">
                    <span className="inline-flex h-6 min-w-[2rem] shrink-0 items-center justify-center rounded-md bg-emerald-50 px-1.5 font-mono text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {String(num).padStart(2, "0")}
                    </span>
                    <h3 className="text-[15px] font-bold tracking-tight text-foreground sm:text-base">
                      {section.title}
                    </h3>
                  </div>
                  <div className="pl-0 sm:pl-11">
                    <LegalRichBody body={section.body} />
                  </div>
                </section>
              );
            })}
          </div>

          <footer className="mt-8 border-t border-border-subtle pt-5 text-center text-xs text-text-tertiary">
            ANNAM.AI Foundation · AnnaDatha Platform
            {version ? ` · v${version}` : ""}
            {effectiveDateLabel ? ` · Effective ${effectiveDateLabel}` : ""}
          </footer>
        </article>
      </div>
    </div>
  );
}
