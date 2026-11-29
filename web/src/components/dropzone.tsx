import { IconArrowUp } from "@tabler/icons-react";
import { useRef, useState } from "react";
import type { DragEvent } from "react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/** warpdrop's dashed drop target for one file; a <label>, so keyboard and screen readers work too. */
export const Dropzone = ({
  accept,
  hint,
  onFile,
  title,
}: {
  accept: string;
  hint: string;
  onFile: (file: File) => void;
  title: string;
}) => {
  const [over, setOver] = useState(false);
  // Enter/leave also fire for children, so count them.
  const depth = useRef(0);
  const enter = (e: DragEvent) => {
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const leave = () => {
    depth.current -= 1;
    if (depth.current <= 0) {
      setOver(false);
    }
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    const [file] = e.dataTransfer.files;
    if (file) {
      onFile(file);
    }
  };
  return (
    <label
      className="group/drop border-input hover:border-ring hover:bg-muted/40 focus-within:border-ring focus-within:ring-ring/50 data-over:border-foreground data-over:bg-muted/60 relative flex min-h-64 cursor-pointer rounded-2xl border-2 border-dashed transition-colors focus-within:ring-3"
      data-over={over || undefined}
      onDragEnter={enter}
      onDragLeave={leave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={drop}
    >
      <Empty>
        <EmptyHeader>
          <EmptyMedia
            className="group-data-over/drop:bg-foreground group-data-over/drop:text-background size-11 rounded-xl transition-transform group-hover/drop:-translate-y-0.5 group-data-over/drop:-translate-y-1"
            variant="icon"
          >
            <IconArrowUp className="size-5" />
          </EmptyMedia>
          <EmptyTitle className="text-base">
            {over ? "Release to add it" : title}
          </EmptyTitle>
          <EmptyDescription>{hint}</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <input
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Allow picking the same file again later.
          e.target.value = "";
          if (file) {
            onFile(file);
          }
        }}
        type="file"
      />
    </label>
  );
};
