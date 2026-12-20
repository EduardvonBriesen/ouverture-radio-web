// The token of the invitation's link (public/email/invitation.html) followed
// here (api/account.ts reads it): CONFIG asks for a password to accept it with
// (config/Account.tsx). Its own module, nothing done on loading: the Pi's
// build, which has no accounts, keeps none of api/account.ts.

import {signal} from "@preact/signals";

export const invite = /* @__PURE__ */ signal<string | null>(null);
