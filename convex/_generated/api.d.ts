/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as billing from "../billing.js";
import type * as coachings from "../coachings.js";
import type * as invitations from "../invitations.js";
import type * as model_admins from "../model/admins.js";
import type * as model_billing from "../model/billing.js";
import type * as model_billingPlans from "../model/billingPlans.js";
import type * as model_coachings from "../model/coachings.js";
import type * as model_invitations from "../model/invitations.js";
import type * as model_roles from "../model/roles.js";
import type * as model_signInOrigins from "../model/signInOrigins.js";
import type * as model_users from "../model/users.js";
import type * as status from "../status.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  billing: typeof billing;
  coachings: typeof coachings;
  invitations: typeof invitations;
  "model/admins": typeof model_admins;
  "model/billing": typeof model_billing;
  "model/billingPlans": typeof model_billingPlans;
  "model/coachings": typeof model_coachings;
  "model/invitations": typeof model_invitations;
  "model/roles": typeof model_roles;
  "model/signInOrigins": typeof model_signInOrigins;
  "model/users": typeof model_users;
  status: typeof status;
  users: typeof users;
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
