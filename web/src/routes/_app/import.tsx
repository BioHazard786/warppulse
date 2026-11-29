import {
  IconDatabaseImport,
  IconFileTypeJs,
  IconInfoCircle,
  IconMoodSad,
  IconMoodSmile,
  IconX,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { Dropzone } from "@/components/dropzone";
import {
  FormError,
  PageHeader,
  Section,
  SubmitButton,
} from "@/components/status";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Field, FieldGroup } from "@/components/ui/field";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { useAction } from "@/lib/use-action";
import { importKumaFn } from "@/server/functions/monitors";

type Report = Awaited<ReturnType<typeof importKumaFn>>;

const KB = 1024;

const attachmentState = (
  busy: boolean,
  error: string | undefined,
  done: boolean
) => {
  if (busy) {
    return "processing" as const;
  }
  if (error) {
    return "error" as const;
  }
  return done ? ("done" as const) : ("idle" as const);
};

const ImportPage = () => {
  const queryClient = useQueryClient();
  const [report, setReport] = useState<Report>();
  const [file, setFile] = useState<File>();
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) {
      return;
    }
    run(async () => {
      setReport(await importKumaFn({ data: { text: await file.text() } }));
      await queryClient.invalidateQueries({ queryKey: ["monitors"] });
      await queryClient.invalidateQueries({ queryKey: ["channels"] });
      return;
    });
  };
  return (
    <>
      <PageHeader
        description="In Uptime Kuma, open Settings → Backup and export the JSON file, then upload it here. Notifications become channels and monitors become monitors."
        title="Import from Uptime Kuma"
      />
      <form className="mb-10" onSubmit={submit}>
        <FieldGroup>
          {file ? null : (
            <Dropzone
              accept=".json,application/json"
              hint="or click to browse. The file is read on this server and goes nowhere else."
              onFile={setFile}
              title="Drop your Kuma backup"
            />
          )}
          {file ? (
            <Attachment
              className="w-full"
              state={attachmentState(busy, error, Boolean(report))}
            >
              <AttachmentMedia>
                <IconFileTypeJs />
              </AttachmentMedia>
              <AttachmentContent>
                <AttachmentTitle>{file.name}</AttachmentTitle>
                <AttachmentDescription>
                  {Math.max(1, Math.round(file.size / KB))} KB
                </AttachmentDescription>
              </AttachmentContent>
              <AttachmentActions>
                <AttachmentAction
                  aria-label="Remove file"
                  onClick={() => {
                    setFile(undefined);
                    setReport(undefined);
                  }}
                >
                  <IconX />
                </AttachmentAction>
              </AttachmentActions>
            </Attachment>
          ) : null}
          <FormError error={error} />
          <Field orientation="horizontal">
            <SubmitButton busy={busy} disabled={!file || Boolean(report)}>
              <IconDatabaseImport data-icon="inline-start" />
              Import
            </SubmitButton>
          </Field>
        </FieldGroup>
      </form>
      {report ? (
        <Section
          aside={
            <Link className="underline" to="/">
              go to monitors
            </Link>
          }
          title="Result"
        >
          <Trace>
            <TraceLine>
              <TraceIcon>
                <IconMoodSmile />
              </TraceIcon>
              <TraceTitle>
                Imported {report.monitors} monitors and {report.channels}{" "}
                channels
              </TraceTitle>
            </TraceLine>
            {report.notes.map((n) => (
              <TraceLine key={n}>
                <TraceIcon>
                  <IconInfoCircle />
                </TraceIcon>
                <TraceTitle>{n}</TraceTitle>
              </TraceLine>
            ))}
            {report.skipped.map((n) => (
              <TraceLine key={n} status="error">
                <TraceIcon>
                  <IconMoodSad />
                </TraceIcon>
                <TraceTitle>Skipped</TraceTitle>
                <TraceDescription>{n}</TraceDescription>
              </TraceLine>
            ))}
          </Trace>
        </Section>
      ) : null}
    </>
  );
};

export const Route = createFileRoute("/_app/import")({
  head: () => ({ meta: [{ title: "Import · Warppulse" }] }),
  component: ImportPage,
});
