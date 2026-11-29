import { cn } from "cn";
import type { ReactNode } from "react";

import { TONE_DOT } from "@/lib/format";
import type { Tone } from "@/lib/format";

export interface TimelineEntry {
  body?: ReactNode;
  id: string;
  meta?: ReactNode;
  title: ReactNode;
  tone: Tone;
}

/** Updates of one event, joined by a line in each step's status colour. */
export const EventTimeline = ({ entries }: { entries: TimelineEntry[] }) => (
  <ol className="flex flex-col">
    {entries.map((entry) => (
      <li className="group/entry flex gap-4" key={entry.id}>
        <div aria-hidden className="flex flex-col items-center gap-1.5 pt-1.5">
          <span
            className={cn("size-2.5 shrink-0 rounded-xs", TONE_DOT[entry.tone])}
          />
          <span
            className={cn(
              "w-px flex-1 opacity-60 group-last/entry:hidden",
              TONE_DOT[entry.tone]
            )}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 pb-5 group-last/entry:pb-0">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-medium">{entry.title}</span>
            {entry.meta ? (
              <span className="text-muted-foreground text-xs">
                {entry.meta}
              </span>
            ) : null}
          </p>
          {entry.body ? (
            <p className="text-muted-foreground text-sm leading-relaxed break-words whitespace-pre-wrap">
              {entry.body}
            </p>
          ) : null}
        </div>
      </li>
    ))}
  </ol>
);
