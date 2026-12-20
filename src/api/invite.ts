// The token of the invitation's link (Netlify's invitation email) followed
// here (api/account.ts reads it): CONFIG asks for a password to accept it with
// (config/Account.tsx). Its own module, nothing done on loading: the Pi's
// build, which has no accounts, keeps none of api/account.ts.

import {signal} from "@preact/signals";

export const invite = /* @__PURE__ */ signal<string | null>(null);

/** Logged in just now (an invitation accepted too), the account with no
 * handle: one asked for (config/Account.tsx HandleStart). */
export const handleWanted = /* @__PURE__ */ signal(false);
