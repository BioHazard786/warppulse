import {
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
} from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { EntityAvatar } from "@/components/entity-avatar";
import { Passkeys } from "@/components/passkeys";
import { PageHeader, Section } from "@/components/status";
import { TwoFactor } from "@/components/two-factor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { toast } from "@/components/ui/toast";
import { When } from "@/components/when";
import { passkeysQuery, sessionQuery, sessionsQuery } from "@/lib/queries";
import { describeDevice } from "@/lib/user-agent";
import { revokeSessionFn } from "@/server/functions/session";

const DEVICE_ICONS = {
  desktop: IconDeviceDesktop,
  mobile: IconDeviceMobile,
  tablet: IconDeviceTablet,
};

const Sessions = () => {
  const { data: sessions } = useSuspenseQuery(sessionsQuery);
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: (id: string) => revokeSessionFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: () => {
      toast.add({ title: "Session revoked", type: "success" });
      return queryClient.invalidateQueries(sessionsQuery);
    },
  });
  return (
    <Section aside={`${sessions.length} signed in`} title="Sessions">
      <ItemGroup>
        {sessions.map((s) => {
          const device = describeDevice(s.userAgent);
          const Icon = DEVICE_ICONS[device.kind];
          return (
            <Item key={s.id} variant="outline">
              <ItemMedia variant="icon">
                <Icon />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{device.label}</ItemTitle>
                <ItemDescription>
                  Signed in <When value={s.createdAt} />
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                {s.current ? (
                  <Badge variant="secondary">this device</Badge>
                ) : (
                  <Button
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(s.id)}
                    size="sm"
                    variant="ghost"
                  >
                    Revoke
                  </Button>
                )}
              </ItemActions>
            </Item>
          );
        })}
      </ItemGroup>
    </Section>
  );
};

const SettingsPage = () => {
  const { data: session } = useSuspenseQuery(sessionQuery);
  if (!session) {
    return null;
  }
  return (
    <>
      <PageHeader title="Account settings" />
      <Section className="mb-10" title="Profile">
        <Item variant="outline">
          <ItemMedia>
            <EntityAvatar className="size-10" name={session.user.name} />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{session.user.name}</ItemTitle>
            <ItemDescription>{session.user.email}</ItemDescription>
          </ItemContent>
          {session.user.isAdmin ? (
            <ItemActions>
              <Badge variant="secondary">Instance admin</Badge>
            </ItemActions>
          ) : null}
        </Item>
      </Section>
      <Passkeys className="mb-10" />
      <Section
        aside={session.user.twoFactorEnabled ? "on" : "off"}
        className="mb-10"
        title="Two-factor authentication"
      >
        <TwoFactor enabled={session.user.twoFactorEnabled} />
      </Section>
      <Sessions />
    </>
  );
};

export const Route = createFileRoute("/_app/settings")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(passkeysQuery),
      context.queryClient.ensureQueryData(sessionsQuery),
    ]),
  head: () => ({ meta: [{ title: "Settings · Warppulse" }] }),
  component: SettingsPage,
});
