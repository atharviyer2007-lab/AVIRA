import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import * as db from "./db";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { aviraRouter } from "./avira";
import { loginAdminWithPassword, loginWithPassword, registerPasswordUser, requestPasswordReset, resetPassword, verifyPasswordEmail } from "./passwordAuth";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      try {
        if (ctx.user) await db.revokeUserSessions(ctx.user.id);
      } finally {
        ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      }
      return {
        success: true,
      } as const;
    }),
    passwordRegister: publicProcedure.input(z.object({ email: z.email(), password: z.string().min(12).max(128), name: z.string().trim().min(2).max(160) })).mutation(({ input, ctx }) => registerPasswordUser(input, ctx.req)),
    passwordLogin: publicProcedure.input(z.object({ email: z.email(), password: z.string().min(1).max(128) })).mutation(({ input, ctx }) => loginWithPassword(input, ctx.req, ctx.res)),
    adminPasswordLogin: publicProcedure.input(z.object({ email: z.email(), password: z.string().min(1).max(128) })).mutation(({ input, ctx }) => loginAdminWithPassword(input, ctx.req, ctx.res)),
    passwordVerifyEmail: publicProcedure.input(z.object({ token: z.string().min(30).max(100) })).mutation(({ input }) => verifyPasswordEmail(input.token)),
    passwordRequestReset: publicProcedure.input(z.object({ email: z.email() })).mutation(({ input, ctx }) => requestPasswordReset(input.email, ctx.req)),
    passwordReset: publicProcedure.input(z.object({ token: z.string().min(30).max(100), password: z.string().min(12).max(128) })).mutation(({ input }) => resetPassword(input.token, input.password)),
  }),

  avira: aviraRouter,

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
