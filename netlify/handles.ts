// The handles kept (Netlify Blobs, "handles": name/<handle> -> its user,
// user/<id> -> Profile), for handle.mts and here.mts.

import {getStore} from "@netlify/blobs";

export interface Profile {
  handle: string;
  hidden: boolean; // not shown on the others' maps, the handle kept
}

export const profiles = () => getStore({name: "handles", consistency: "strong"});
