// The admin role (app_metadata.roles, set in the Netlify Identity dashboard):
// whether this account may edit the stations (config/Stations.tsx). Its own
// module, nothing done on loading for the Pi's build, which has no accounts.

import {signal} from "@preact/signals";
import {getUser, onAuthChange, type User} from "@netlify/identity";

export const isAdmin = /* @__PURE__ */ signal(false);

const fromUser = (user: User | null) => Boolean(user?.roles?.includes("admin"));

void getUser().then(user => (isAdmin.value = fromUser(user)));
onAuthChange((_event, user) => (isAdmin.value = fromUser(user)));
