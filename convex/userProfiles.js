import { mutation } from "./_generated/server";
import { v } from "convex/values";

export const saveProfile = mutation({
  args: {
    userId: v.string(), age: v.optional(v.number()), role: v.optional(v.string()), occupation: v.optional(v.string()),
    studyHoursPerDay: v.optional(v.number()), workHoursPerDay: v.optional(v.number()),
    energyMorning: v.optional(v.number()), energyAfternoon: v.optional(v.number()), energyNight: v.optional(v.number()),
    preferredActivities: v.optional(v.array(v.string())), distractions: v.optional(v.array(v.string())),
    workMethod: v.optional(v.string()), personalGoals: v.optional(v.array(v.string())), learningStyle: v.optional(v.string()),
    workloadTolerance: v.optional(v.number()), availableHoursPerDay: v.optional(v.number()), availableSchedule: v.optional(v.any()),
  },
  returns: v.id("userProfiles"),
  handler: async (ctx, args) => {
    const existingProfile = await ctx.db.query("userProfiles").withIndex("by_user_id", (query) => query.eq("userId", args.userId)).unique();
    const profile = { ...args, updatedAt: Date.now() };
    if (existingProfile) {
      await ctx.db.patch(existingProfile._id, profile);
      return existingProfile._id;
    }
    return ctx.db.insert("userProfiles", profile);
  },
});
