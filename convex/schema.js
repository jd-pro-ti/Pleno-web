import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    classroomConnectedAt: v.optional(v.number()),
    classroomEnabled: v.optional(v.boolean()),
    createdAt: v.number(),
    email: v.string(),
    googleId: v.string(),
    name: v.string(),
    picture: v.optional(v.string()),
    pushToken: v.optional(v.string()),
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
  })
    .index("by_email", ["email"])
    .index("by_google_id", ["googleId"]),

  userProfiles: defineTable({
    age: v.optional(v.number()), availableHoursPerDay: v.optional(v.number()), availableSchedule: v.optional(v.any()),
    distractions: v.optional(v.array(v.string())), energyAfternoon: v.optional(v.number()), energyMorning: v.optional(v.number()),
    energyNight: v.optional(v.number()), learningStyle: v.optional(v.string()), occupation: v.optional(v.string()),
    personalGoals: v.optional(v.array(v.string())), preferredActivities: v.optional(v.array(v.string())), role: v.optional(v.string()),
    studyHoursPerDay: v.optional(v.number()), updatedAt: v.number(), userId: v.string(), workHoursPerDay: v.optional(v.number()),
    workMethod: v.optional(v.string()), workloadTolerance: v.optional(v.number()),
  }).index("by_user_id", ["userId"]),
});
