import { IconExternalLink } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";

import { AsciiLogo } from "@/components/ascii-logo";
import { GithubIcon } from "@/components/brand-icons";
import { SiteFooter } from "@/components/site-footer";
import { Section } from "@/components/status";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";

const GITHUB = "https://github.com/BioHazard786";

interface App {
  blurb: string;
  here?: boolean;
  live?: string;
  name: string;
  repo: string;
}

// Same list as the about page of Warpdrop, plus this app.
const APPS: App[] = [
  {
    blurb:
      "Self-hosted uptime monitoring with status pages, incidents and alerts for every client.",
    here: true,
    name: "Warppulse",
    repo: `${GITHUB}/warppulse`,
  },
  {
    blurb:
      "Temporary file hosting with expiry, burn-after-reading and optional passwords.",
    live: "https://stash.warplabs.info",
    name: "Warpstash",
    repo: `${GITHUB}/warpstash`,
  },
  {
    blurb:
      "Privacy-first, self-hostable file sharing from device to device. Like AirDrop, without the cloud.",
    live: "https://drop.warplabs.info",
    name: "Warpdrop",
    repo: `${GITHUB}/warpdrop`,
  },
  {
    blurb:
      "Zero-knowledge secret sharing: encrypted in your browser, so the server never sees the plaintext.",
    live: "https://vault.warplabs.info",
    name: "Warpvault",
    repo: `${GITHUB}/warpvault`,
  },
  {
    blurb:
      "Self-hosted credential vault for small teams: logins, API keys and SSH keys by project, with every reveal audited.",
    name: "Warpkey",
    repo: `${GITHUB}/warpkey`,
  },
  {
    blurb:
      "Browse and watch 30,000+ free live TV channels in a fast, local-first app with a retro handheld look.",
    live: "https://tv.warplabs.info",
    name: "Warptv",
    repo: `${GITHUB}/warptv`,
  },
];

const link =
  "inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground";

const AboutPage = () => (
  <div className="relative flex min-h-svh flex-col">
    <div className="absolute top-4 right-4">
      <ThemeToggle />
    </div>
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 pt-16 pb-16 sm:px-6 sm:pt-20">
      <section className="flex flex-col gap-5">
        <AsciiLogo />
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-2xl tracking-tight text-balance sm:text-3xl">
            Small tools that do one thing well.
          </h1>
          <p className="text-muted-foreground text-base leading-relaxed text-pretty">
            Warp is a family of open-source, self-hostable utilities. Use the
            hosted versions, or run your own with a single container.
          </p>
        </div>
      </section>
      <Section title="The Warp family">
        <ul className="flex flex-col gap-3">
          {APPS.map((app) => (
            <li
              className="bg-card text-card-foreground flex flex-col gap-2 rounded-2xl border p-4"
              key={app.name}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-medium">{app.name}</h2>
                {app.here ? (
                  <Badge variant="secondary">you are here</Badge>
                ) : null}
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {app.blurb}
              </p>
              <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
                {app.live ? (
                  <a
                    className={link}
                    href={app.live}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {app.live.replace("https://", "")}{" "}
                    <IconExternalLink className="size-3.5" />
                  </a>
                ) : null}
                <a
                  className={link}
                  href={app.repo}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <GithubIcon className="size-3.5" /> source
                </a>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="The developer">
        <p className="text-muted-foreground text-sm leading-relaxed">
          Built and maintained by Mohd Zaid (
          <a
            className={link}
            href={GITHUB}
            rel="noopener noreferrer"
            target="_blank"
          >
            @BioHazard786
          </a>
          ). Everything here is open source: bug reports, ideas and pull
          requests are welcome.
        </p>
      </Section>
    </main>
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 sm:px-6">
      <SiteFooter />
    </div>
  </div>
);

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [{ title: "About · Warppulse" }] }),
  component: AboutPage,
});
