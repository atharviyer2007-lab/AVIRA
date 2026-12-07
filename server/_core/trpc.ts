import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    // Never leak internals, but do give people an actionable message.
    // Messages on these codes are authored in server code for end users;
    // validation (Zod) and unexpected errors get fixed generic text.
    const isValidation = error.cause instanceof ZodError;
    const safeMessage =
      error.code === "UNAUTHORIZED" ? "Authentication required"
      : error.code === "FORBIDDEN" ? "Access denied"
      : error.code === "NOT_FOUND" ? "Not found"
      : error.code === "TOO_MANY_REQUESTS" ? "Too many attempts. Please wait about 15 minutes before trying again."
      : error.code === "SERVICE_UNAVAILABLE" ? "Service temporarily unavailable. Please try again in a few minutes."
      : error.code === "BAD_REQUEST" ? (isValidation ? "Please check the details you entered and try again." : error.message)
      : "Request could not be completed. Please try again.";
    return { ...shape, message: safeMessage };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
