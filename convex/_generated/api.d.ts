/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as auth from "../auth.js";
import type * as billing from "../billing.js";
import type * as body from "../body.js";
import type * as bodyPoints from "../bodyPoints.js";
import type * as clientTests from "../clientTests.js";
import type * as coachings from "../coachings.js";
import type * as comments from "../comments.js";
import type * as crons from "../crons.js";
import type * as endurance from "../endurance.js";
import type * as exercises from "../exercises.js";
import type * as favorites from "../favorites.js";
import type * as goals from "../goals.js";
import type * as invitations from "../invitations.js";
import type * as library from "../library.js";
import type * as maxes from "../maxes.js";
import type * as model_admins from "../model/admins.js";
import type * as model_billing from "../model/billing.js";
import type * as model_billingPlans from "../model/billingPlans.js";
import type * as model_bodyFigure from "../model/bodyFigure.js";
import type * as model_bodyParts from "../model/bodyParts.js";
import type * as model_bodyPlaces from "../model/bodyPlaces.js";
import type * as model_bodyPoints from "../model/bodyPoints.js";
import type * as model_bodySets from "../model/bodySets.js";
import type * as model_coachings from "../model/coachings.js";
import type * as model_comments from "../model/comments.js";
import type * as model_cycles from "../model/cycles.js";
import type * as model_dates from "../model/dates.js";
import type * as model_deletions from "../model/deletions.js";
import type * as model_effort from "../model/effort.js";
import type * as model_endurance from "../model/endurance.js";
import type * as model_enduranceResults from "../model/enduranceResults.js";
import type * as model_favorites from "../model/favorites.js";
import type * as model_goals from "../model/goals.js";
import type * as model_invitations from "../model/invitations.js";
import type * as model_library from "../model/library.js";
import type * as model_maxes from "../model/maxes.js";
import type * as model_measurements from "../model/measurements.js";
import type * as model_notebook from "../model/notebook.js";
import type * as model_notifications from "../model/notifications.js";
import type * as model_ownExercises from "../model/ownExercises.js";
import type * as model_ownTests from "../model/ownTests.js";
import type * as model_planChanges from "../model/planChanges.js";
import type * as model_planEdits from "../model/planEdits.js";
import type * as model_programs from "../model/programs.js";
import type * as model_recordings from "../model/recordings.js";
import type * as model_reports from "../model/reports.js";
import type * as model_reviews from "../model/reviews.js";
import type * as model_roles from "../model/roles.js";
import type * as model_shownTrainings from "../model/shownTrainings.js";
import type * as model_signInOrigins from "../model/signInOrigins.js";
import type * as model_sizes from "../model/sizes.js";
import type * as model_skips from "../model/skips.js";
import type * as model_steps from "../model/steps.js";
import type * as model_summaries from "../model/summaries.js";
import type * as model_tests from "../model/tests.js";
import type * as model_trainings from "../model/trainings.js";
import type * as model_unsaved from "../model/unsaved.js";
import type * as model_users from "../model/users.js";
import type * as model_videos from "../model/videos.js";
import type * as model_visits from "../model/visits.js";
import type * as model_weights from "../model/weights.js";
import type * as notebook from "../notebook.js";
import type * as notifications from "../notifications.js";
import type * as ownExercises from "../ownExercises.js";
import type * as ownTests from "../ownTests.js";
import type * as programs from "../programs.js";
import type * as push from "../push.js";
import type * as recordings from "../recordings.js";
import type * as reports from "../reports.js";
import type * as results from "../results.js";
import type * as reviews from "../reviews.js";
import type * as samples from "../samples.js";
import type * as savedPlans from "../savedPlans.js";
import type * as sizes from "../sizes.js";
import type * as status from "../status.js";
import type * as tests from "../tests.js";
import type * as trainings from "../trainings.js";
import type * as users from "../users.js";
import type * as visits from "../visits.js";
import type * as weights from "../weights.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  auth: typeof auth;
  billing: typeof billing;
  body: typeof body;
  bodyPoints: typeof bodyPoints;
  clientTests: typeof clientTests;
  coachings: typeof coachings;
  comments: typeof comments;
  crons: typeof crons;
  endurance: typeof endurance;
  exercises: typeof exercises;
  favorites: typeof favorites;
  goals: typeof goals;
  invitations: typeof invitations;
  library: typeof library;
  maxes: typeof maxes;
  "model/admins": typeof model_admins;
  "model/billing": typeof model_billing;
  "model/billingPlans": typeof model_billingPlans;
  "model/bodyFigure": typeof model_bodyFigure;
  "model/bodyParts": typeof model_bodyParts;
  "model/bodyPlaces": typeof model_bodyPlaces;
  "model/bodyPoints": typeof model_bodyPoints;
  "model/bodySets": typeof model_bodySets;
  "model/coachings": typeof model_coachings;
  "model/comments": typeof model_comments;
  "model/cycles": typeof model_cycles;
  "model/dates": typeof model_dates;
  "model/deletions": typeof model_deletions;
  "model/effort": typeof model_effort;
  "model/endurance": typeof model_endurance;
  "model/enduranceResults": typeof model_enduranceResults;
  "model/favorites": typeof model_favorites;
  "model/goals": typeof model_goals;
  "model/invitations": typeof model_invitations;
  "model/library": typeof model_library;
  "model/maxes": typeof model_maxes;
  "model/measurements": typeof model_measurements;
  "model/notebook": typeof model_notebook;
  "model/notifications": typeof model_notifications;
  "model/ownExercises": typeof model_ownExercises;
  "model/ownTests": typeof model_ownTests;
  "model/planChanges": typeof model_planChanges;
  "model/planEdits": typeof model_planEdits;
  "model/programs": typeof model_programs;
  "model/recordings": typeof model_recordings;
  "model/reports": typeof model_reports;
  "model/reviews": typeof model_reviews;
  "model/roles": typeof model_roles;
  "model/shownTrainings": typeof model_shownTrainings;
  "model/signInOrigins": typeof model_signInOrigins;
  "model/sizes": typeof model_sizes;
  "model/skips": typeof model_skips;
  "model/steps": typeof model_steps;
  "model/summaries": typeof model_summaries;
  "model/tests": typeof model_tests;
  "model/trainings": typeof model_trainings;
  "model/unsaved": typeof model_unsaved;
  "model/users": typeof model_users;
  "model/videos": typeof model_videos;
  "model/visits": typeof model_visits;
  "model/weights": typeof model_weights;
  notebook: typeof notebook;
  notifications: typeof notifications;
  ownExercises: typeof ownExercises;
  ownTests: typeof ownTests;
  programs: typeof programs;
  push: typeof push;
  recordings: typeof recordings;
  reports: typeof reports;
  results: typeof results;
  reviews: typeof reviews;
  samples: typeof samples;
  savedPlans: typeof savedPlans;
  sizes: typeof sizes;
  status: typeof status;
  tests: typeof tests;
  trainings: typeof trainings;
  users: typeof users;
  visits: typeof visits;
  weights: typeof weights;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
};
