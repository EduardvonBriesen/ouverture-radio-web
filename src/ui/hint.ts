// What the key hovered or focused does, in a word: the display shows it in
// its top right corner (Key.tsx sets it, App.tsx shows it).

import {store} from "../lib/store";

export const hint = store({word: ""});
