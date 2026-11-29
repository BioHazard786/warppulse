import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
  getCookie,
  getRequestHost,
  getRequestIP,
  setCookie,
} from "@tanstack/react-start/server";
import { z } from "zod";

import { db } from "@/db/index";

import {
  findPublicPage,
  passcodeToken,
  publicStatus,
  verifyPasscode,
} from "../domain/status-pages";
import { subscribe } from "../domain/subscribers";
import { appBaseUrl, authSecret } from "../env";
import { errorMiddleware } from "../middleware";
import { createRateLimiter } from "../rate-limit";

/** Reserved slug meaning "find the page by the request's Host" (slugs cannot start with _). */
export const DOMAIN_SLUG = "_domain";
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const passcodeLimiter = createRateLimiter({ max: 10, windowMs: 10 * 60_000 });
const subscribeLimiter = createRateLimiter({ max: 5, windowMs: 10 * 60_000 });

const cookieName = (pageId: string) => `wp_sp_${pageId}`;

const lookup = (slug: string) =>
  slug === DOMAIN_SLUG
    ? findPublicPage(db, {
        domain: getRequestHost({ xForwardedHost: true }).split(":")[0],
      })
    : findPublicPage(db, { slug });

export const getPublicStatusFn = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().min(1).max(64) }))
  .handler(async ({ data }) => {
    const page = await lookup(data.slug);
    if (!page) {
      throw notFound();
    }
    if (
      page.passcodeHash &&
      getCookie(cookieName(page.id)) !== passcodeToken(authSecret(), page)
    ) {
      return { locked: true as const, title: page.title };
    }
    return { locked: false as const, status: await publicStatus(db, page) };
  });

export const unlockStatusPageFn = createServerFn({ method: "POST" })
  .middleware([errorMiddleware])
  .validator(
    z.object({ passcode: z.string().max(200), slug: z.string().min(1).max(64) })
  )
  .handler(async ({ data }) => {
    const page = await lookup(data.slug);
    if (!page) {
      throw notFound();
    }
    if (
      !passcodeLimiter(
        `${getRequestIP({ xForwardedFor: true }) ?? "?"}:${page.id}`
      )
    ) {
      throw new Error("Too many attempts. Try again in a few minutes.");
    }
    if (!(await verifyPasscode(page, data.passcode))) {
      throw new Error("Wrong passcode.");
    }
    setCookie(cookieName(page.id), passcodeToken(authSecret(), page), {
      httpOnly: true,
      maxAge: THIRTY_DAYS_SECONDS,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  });

export const subscribeFn = createServerFn({ method: "POST" })
  .middleware([errorMiddleware])
  .validator(
    z.object({
      kind: z.string().max(20),
      slug: z.string().min(1).max(64),
      target: z.string().max(500),
    })
  )
  .handler(async ({ data }) => {
    const page = await lookup(data.slug);
    if (!page) {
      throw notFound();
    }
    // Locked pages only accept subscribers who have unlocked them.
    if (
      page.passcodeHash &&
      getCookie(cookieName(page.id)) !== passcodeToken(authSecret(), page)
    ) {
      throw new Error("Unlock the page first.");
    }
    if (
      !subscribeLimiter(
        `${getRequestIP({ xForwardedFor: true }) ?? "?"}:${page.id}`
      )
    ) {
      throw new Error("Too many attempts. Try again in a few minutes.");
    }
    await subscribe(db, page, data, appBaseUrl());
  });
