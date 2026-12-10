import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import * as db from "./db";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { deleteReportOrder, getUpiInfo, listMyReports, listReportsForAdmin, reviewReportPayment, submitReportUtr } from "./reportOrders";
import { aviraRouter } from "./avira";
import { loginAdminWithPassword, loginWithPassword, registerPasswordUser, requestPasswordReset, resetPassword, verifyPasswordEmail } from "./passwordAuth";
import { requestEmailLoginCode, verifyEmailLoginCode } from "./emailCodeAuth";
import { loginWithGoogle } from "./googleAuth";
import { verifyAdminMfaChallenge, ADMIN_MFA_CHALLENGE_COOKIE } from "./adminMfa";
import { listWaitlistForAdmin, submitWaitlistRequest, withdrawWaitlistRequest } from "./waitlist";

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
        ctx.res.clearCookie(ADMIN_MFA_CHALLENGE_COOKIE, { ...cookieOptions, sameSite: "strict", maxAge: -1 });
      }
      return {
        success: true,
      } as const;
    }),
    passwordRegister: publicProcedure.input(z.object({ email: z.email(), password: z.string().min(12).max(128), name: z.string().trim().min(2).max(160) })).mutation(({ input, ctx }) => registerPasswordUser(input, ctx.req)),
    passwordLogin: publicProcedure.input(z.object({ email: z.email(), password: z.string().min(1).max(128) })).mutation(({ input, ctx }) => loginWithPassword(input, ctx.req, ctx.res)),
    adminPasswordLogin: publicProcedure.input(z.object({ email: z.email(), password: z.string().min(1).max(128) })).mutation(({ input, ctx }) => loginAdminWithPassword(input, ctx.req, ctx.res)),
    emailCodeRequest: publicProcedure.input(z.object({ email: z.email().max(320) })).mutation(({ input, ctx }) => requestEmailLoginCode(input.email, ctx.req)),
    emailCodeVerify: publicProcedure.input(z.object({ email: z.email().max(320), code: z.string().regex(/^\d{6}$/) })).mutation(({ input, ctx }) => verifyEmailLoginCode(input, ctx.req, ctx.res)),
    googleLogin: publicProcedure.input(z.object({ credential: z.string().min(20).max(8192) })).mutation(({ input, ctx }) => loginWithGoogle(input.credential, ctx.req, ctx.res)),
    adminMfaVerify: publicProcedure.input(z.object({ code: z.string().regex(/^\d{6}$/) })).mutation(({ input, ctx }) => verifyAdminMfaChallenge(input, ctx.req, ctx.res)),
    passwordVerifyEmail: publicProcedure.input(z.object({ token: z.string().min(30).max(100) })).mutation(({ input }) => verifyPasswordEmail(input.token)),
    passwordRequestReset: publicProcedure.input(z.object({ email: z.email() })).mutation(({ input, ctx }) => requestPasswordReset(input.email, ctx.req)),
    passwordReset: publicProcedure.input(z.object({ token: z.string().min(30).max(100), password: z.string().min(12).max(128) })).mutation(({ input }) => resetPassword(input.token, input.password)),
  }),

  waitlist: router({
    submit: publicProcedure.input(z.object({ name: z.string().max(160), email: z.string().max(320), postalCode: z.string().max(6), interest: z.enum(["service_updates", "callback", "location_updates"]), consentVersion: z.string().max(64), website: z.string().max(500).optional() })).mutation(({ input, ctx }) => submitWaitlistRequest(input, ctx.req)),
    withdraw: publicProcedure.input(z.object({ token: z.string().max(100) })).mutation(({ input }) => withdrawWaitlistRequest(input.token)),
    adminRecords: adminProcedure.query(() => listWaitlistForAdmin()),
  }),

  avira: aviraRouter,

  reportOrders: router({
    mine: protectedProcedure.query(({ ctx }) => listMyReports(ctx.user.id)),
    paymentInfo: protectedProcedure.query(() => getUpiInfo()),
    submitUtr: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), utr: z.string().max(60) })).mutation(({ ctx, input }) => submitReportUtr(ctx.user.id, input)),
    adminList: adminProcedure.query(() => listReportsForAdmin()),
    adminReview: adminProcedure.input(z.object({ orderId: z.number().int().positive(), decision: z.enum(["approve", "reject"]), note: z.string().max(500).optional() })).mutation(({ ctx, input }) => reviewReportPayment(ctx.user.id, input)),
    adminDelete: adminProcedure.input(z.object({ orderId: z.number().int().positive() })).mutation(({ ctx, input }) => deleteReportOrder(ctx.user.id, input.orderId)),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
