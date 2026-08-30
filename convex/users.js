import { mutation } from "./_generated/server";
import { v } from "convex/values";

export const storeUser = mutation({
  args: {
    googleId: v.string(),
    name: v.string(),
    email: v.string(),
    picture: v.string(),
  },
  handler: async (ctx, args) => {
    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_google_id", (query) => query.eq("googleId", args.googleId))
      .unique();
    const now = Date.now();

    if (existingUser) {
      await ctx.db.patch(existingUser._id, {
        name: args.name,
        email: args.email,
        picture: args.picture || undefined,
      });
      return existingUser._id;
    }

    return ctx.db.insert("users", { ...args, createdAt: now });
  },
});
