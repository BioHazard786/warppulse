import { IconAlertTriangle } from "@tabler/icons-react";

import { UsageRings } from "@/components/usage-rings";
import { usageOf, wasRead } from "@/lib/usage";
import type { HostSnapshot } from "@/lib/usage";

/** One host snapshot: a ring per resource, the same figures as text, and the load under them. */
export const HostUsage = ({ snap }: { snap: HostSnapshot }) => {
  const usage = usageOf(snap);
  const loads = [
    { label: "1 min", value: snap.load1 },
    { label: "5 min", value: snap.load5 },
    { label: "15 min", value: snap.load15 },
  ];
  return (
    <div className="flex w-full flex-col gap-4">
      {usage.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2">
            <UsageRings usage={usage} />
            <dl className="flex min-w-36 flex-1 flex-col divide-y">
              {usage.map((u) => (
                <div
                  className="flex flex-wrap items-baseline justify-between gap-x-2 py-2"
                  key={u.label}
                >
                  <dt className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ backgroundColor: u.color }}
                    />
                    {u.label}
                  </dt>
                  <dd className="font-medium tabular-nums">{u.percent}%</dd>
                  <dd className="text-muted-foreground w-full truncate text-xs tabular-nums">
                    {u.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          {wasRead(snap, "load") ? (
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t pt-4">
              <span className="text-muted-foreground font-mono text-xs tracking-wider uppercase">
                Load average
              </span>
              <dl className="flex gap-5">
                {loads.map(({ label, value }) => (
                  <div className="flex items-baseline gap-2" key={label}>
                    <dt className="text-muted-foreground text-xs">{label}</dt>
                    <dd className="font-medium tabular-nums">
                      {value?.toFixed(2) ?? "—"}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </>
      ) : null}
      {snap.errors?.map((e) => (
        <p
          className="text-muted-foreground flex items-start gap-2 text-xs"
          key={e}
        >
          <IconAlertTriangle
            aria-hidden
            className="text-degraded-ink size-4 shrink-0"
          />
          <span className="min-w-0 break-words">{e}</span>
        </p>
      ))}
    </div>
  );
};
