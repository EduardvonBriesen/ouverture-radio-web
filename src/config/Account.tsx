// In the config (the browser build): signed in (Netlify Identity), the notes,
// favorites and settings are the same on every device signed in
// (api/account.ts sends them); a sentence of its own: "Signed in as ___, do
// you want to log out?" Signed out, a line saying so: "With ___ and ___,
// you can log in.", "log in" sending them.
// Accounts are by invitation only (ask ED): its link
// (Netlify's invitation email) opens a page of its own for a password, to log in with (Join).
// The handle the others see on their maps (a setting, anyone's, the same as
// another's if they like: api/listeners.ts), signed in or out (then kept in
// this browser only): a sentence of the config's (Live). First here, signed
// out, or logged in with none: a page of its own asking for it, or anonymous
// (HandleStart).
// The fields checked (useFields) when sent, then as typed: a field
// wrong lit red, what is wrong at its right (in a sentence: at its end).

import "./Account.css";
import "../ui/StartScreen.css"; // Join, HandleStart: a page of its own
import {useEffect, useRef, useState} from "preact/hooks";
import type {InputHTMLAttributes, TargetedEvent} from "preact";
import {acceptInvite, getUser, login, logout, onAuthChange, type User} from "@netlify/identity";
import {invite} from "../api/invite";
import {changeSettings} from "@api";
import {joinAsGuest} from "../api/account";
import {listeners} from "../api/listeners";
import {load, loadSettings} from "../lib/stored";
import {RESERVED_HANDLE, asHandle, handleError} from "../lib/listeners";
import {Key} from "../ui/Key";

/** A form's fields, "" at first: what `check` finds wrong with each ("" nothing; a sentence's end: "…, you
 * cannot log in, that's not an email address.") told once it is sent, then as typed; none wrong, `send`,
 * one at a time. */
function useFields<K extends string>(
  empty: Record<K, string>,
  check: (typed: Record<K, string>) => Record<K, string>,
  send: (typed: Record<K, string>) => Promise<void>,
) {
  const [typed, setTyped] = useState(empty);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);
  const errors = check(typed);
  const wrong = (Object.values(errors) as string[]).find(Boolean) ?? ""; // the first field's
  return {
    wrong: sent ? wrong : "",
    field: (name: K) => ({
      id: `account-${name}`,
      value: typed[name],
      onInput: (e: TargetedEvent<HTMLInputElement>) => {
        const {value} = e.currentTarget;
        setTyped(was => ({...was, [name]: value}));
      },
      "aria-invalid": sent && !!errors[name],
    }),
    onSubmit: async (e: Event) => {
      e.preventDefault();
      setSent(true);
      if (wrong || sending.current) return;
      sending.current = true;
      await send(typed);
      sending.current = false;
    },
  };
}

/** A form's field in a sentence, as wide as it; what is wrong said at the
 * sentence's end. */
function Field(props: InputHTMLAttributes<HTMLInputElement> & {value: string; placeholder: string}) {
  return (
    <input
      class="field live-field"
      aria-describedby="account-error"
      style={{width: `${(props.value || props.placeholder).length}ch`}}
      {...props}
    />
  );
}

/** What went wrong, as the page says it: lower case. */
const failure = (error: unknown) => String(error instanceof Error ? error.message : error).toLowerCase();

export function Account() {
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    void getUser().then(setUser);
    return onAuthChange((_event, user) => setUser(user));
  }, []);

  const {wrong, field, onSubmit} = useFields(
    {email: "", password: ""},
    ({email, password}) => ({
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "that's not an email address",
      password: password ? "" : "the password is missing",
    }),
    async ({email, password}) => {
      setMessage("");
      await login(email, password).catch(error => setMessage(failure(error)));
    },
  );
  const said = wrong || message; // the first wrong field's error, else the login's

  if (user)
    return (
      <div class="account">
        <p>
          Signed in as <span class="account-user">{user.email}</span>, do you want to{" "}
          <span class="keep">
            <Key text="log out" onClick={() => void logout()} />?
          </span>
        </p>
      </div>
    );
  return (
    <form class="account" noValidate onSubmit={onSubmit}>
      {/* one sentence, its fields in it, "log in" (as Enter) sending them;
            what is wrong at its end, as the handle's (Live) */}
      <p>
        With {/* text, not email: an email field tells no caret's place (ui/Caret.tsx) */}
        <Field
          {...field("email")}
          type="text"
          inputmode="email"
          placeholder="email"
          autocomplete="email"
          autocapitalize="off"
          spellcheck={false}
        />{" "}
        and{" "}
        <span class="keep">
          <Field {...field("password")} type="password" placeholder="password" autocomplete="current-password" />,
        </span>{" "}
        {/* wrong: "you cannot log in, why", the why red */}
        {said ? "you cannot " : "you can "}
        <span class="keep">
          <Key type="submit" text="log in" />
          {said ? "," : "."}
        </span>
        <span role="status">
          {said && (
            <>
              {" "}
              <span class="account-error" id="account-error">
                {said}
              </span>
              .
            </>
          )}
        </span>
      </p>
      <p>If you do not have a login, reach out to ED.</p>
    </form>
  );
}

const TYPED_MS = 800; // typing stopped this long: the handle kept

/** In the config: "You're online as ___ on the map." (none yet: "You should
 * add a ___ to show on the map."), the handle typed in its place, kept when the typing stops (wrong: not kept, "You cannot go
 * as ___: what is wrong.", a reserved word "You cannot go as ___."; empty:
 * unseen). With a handle, "online" a key, lit; pressed,
 * "offline" (unseen, the handle kept, the "as ___" gone: "You're offline on
 * the map."), and pressed again, online. */
export function Live({onDone}: {onDone?: () => void}) {
  const [typed, setTyped] = useState(listeners.handle);
  useEffect(() => setTyped(listeners.handle), [listeners.handle]); // another device's, signed in
  const typedHandle = asHandle(typed);
  const wrong = typedHandle ? handleError(typedHandle) : "";
  const cannot = wrong && !listeners.offline; // offline, no error said
  useEffect(() => {
    if (onDone || wrong || typedHandle === listeners.handle) return; // first here: kept by start
    const kept = setTimeout(keep, TYPED_MS);
    return () => clearTimeout(kept);
  }, [typedHandle, wrong]);
  function keep() {
    void changeSettings({handle: typedHandle});
    joinAsGuest(); // signed out, the first: on the maps now
  }
  // the handle typed in the sentence: not while offline with one (nothing to type)
  const field = !(listeners.handle && listeners.offline) && (
    <input
      class="field live-field"
      id="live-handle"
      type="text"
      value={typed}
      placeholder="name"
      aria-label="Your name on the others' maps"
      aria-invalid={!!cannot}
      aria-describedby="live-handle-error"
      style={{width: `${(typed || "name").length}ch`}} // as wide as it: the sentence goes on after it
      onInput={e => setTyped(e.currentTarget.value)}
      autocomplete="username"
      autocapitalize="off"
      spellcheck={false}
    />
  );
  // the field in one place, the words around it changing (each as long before
  // it, 17 characters: the name where it was): typed on, not lost
  const sentence = (
    <p class="config-line">
      {cannot ? (
        "You cannot go as "
      ) : !listeners.handle ? (
        "You should add a "
      ) : (
        <>
          You are{" "}
          <Key
            text={listeners.offline ? "offline" : "online"}
            aria-pressed={!listeners.offline}
            onClick={() => void changeSettings({offline: !listeners.offline})}
          />
          {field && " as "}
        </>
      )}
      <span class="keep">
        {field}
        {cannot && (wrong === RESERVED_HANDLE ? "." : ",")}
      </span>
      {cannot ? (
        <>
          {/* a word kept for no one: no why ("You cannot go as ed.") */}
          {wrong !== RESERVED_HANDLE && (
            <>
              {" "}
              <span id="live-handle-error">{wrong}</span>.
            </>
          )}
        </>
      ) : !listeners.handle ? (
        " to show on the map."
      ) : (
        ", listeners can see you on the map."
      )}
    </p>
  );
  if (!onDone) return sentence;
  // first here (HandleStart), a sentence of its own, the field where it was
  // ("Set your " and "Hi there ", 9 characters): "enter" keeps what is typed
  return (
    <form
      class="account"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        if (wrong) return;
        if (typedHandle) keep();
        onDone();
      }}
    >
      <p class="config-line">
        {typedHandle ? "Hi there " : "Set your "}
        <span class="keep">
          {field}
          {typedHandle ? "," : ""}
        </span>{" "}
        {!typedHandle ? (
          <>
            or stay{" "}
            <span class="keep">
              <Key text="anonymous" onClick={onDone} />.
            </span>
          </>
        ) : wrong ? (
          <>
            sorry but{" "}
            <span class="account-error" id="live-handle-error">
              {wrong}
            </span>
            .
          </>
        ) : (
          <>
            please{" "}
            <span class="keep">
              <Key type="submit" text="enter" />.
            </span>
          </>
        )}
      </p>
    </form>
  );
}

const ASKED_KEY = "radio-web-handle-asked";

/** Ask for a handle first: never asked in this browser, no handle yet, not signed in, not invited. */
export const askHandle = async () =>
  !load(ASKED_KEY, false) && !loadSettings().handle && !invite.value && !(await getUser().catch(() => null));

/** First here, signed out, or logged in just now with no handle
 * (api/account.ts): a page of its own as Join's, the config's
 * sentence (Live) for a handle to be seen by on the others' maps (kept in
 * this browser): "Set your ___ or stay anonymous.", typed "Hi there ___,
 * please enter." (wrong: "Hi there ___, sorry but what is wrong."); anonymous:
 * unseen, seeing none (a handle can be chosen in the config later). Asked once. */
export function HandleStart({onDone}: {onDone: () => void}) {
  useEffect(() => document.getElementById("live-handle")?.focus(), []);
  return (
    <div class="start join">
      <Live
        onDone={() => {
          localStorage.setItem(ASKED_KEY, "true");
          onDone();
        }}
      />
    </div>
  );
}

/** Invited (the invitation's link: api/account.ts): a page of its own over
 * the rest (ui/StartScreen.css), a sentence as HandleStart's, the password only (a handle is the config's):
 * "Hi there Ana, set a ___ and type it ___ to log in." (no handle in this
 * browser: "Set a ___ …"); wrong: "…, sorry but what is wrong." Accepted,
 * signed in (onAuthChange: this browser's handle, the account's then) and gone. App.tsx shows it. */
export function Join() {
  const [message, setMessage] = useState("");
  const stored = loadSettings().handle ?? "";
  const {wrong, field, onSubmit} = useFields(
    {password: "", confirm: ""},
    ({password, confirm}) => ({
      password: password.length < 8 ? "a password needs 8 characters at least" : "",
      // the same twice: no typing mistake in a password nobody has seen
      confirm: password === confirm ? "" : "the two are not the same",
    }),
    async ({password}) => {
      setMessage("");
      try {
        await acceptInvite(invite.value!, password);
        invite.value = null;
      } catch (error) {
        setMessage(failure(error));
      }
    },
  );
  const said = wrong || message; // the first wrong field's error, else the invitation's
  useEffect(() => document.querySelector<HTMLInputElement>(".join .field")?.focus(), []);
  return (
    <div class="start join">
      <form
        class="account"
        noValidate
        onInput={() => setMessage("")} // typed on: "log in" again, the failure gone
        onSubmit={onSubmit}
      >
        <p class="config-line">
          {stored ? (
            <>
              Hi there <span class="keep">{stored},</span> set a{" "}
            </>
          ) : (
            "Set a "
          )}
          <Field {...field("password")} type="password" placeholder="password" autocomplete="new-password" /> and type
          it{" "}
          <span class="keep">
            <Field {...field("confirm")} type="password" placeholder="again" autocomplete="new-password" />
            {said ? "," : ""}
          </span>{" "}
          {said ? (
            <span role="status">
              sorry but{" "}
              <span class="account-error" id="account-error">
                {said}
              </span>
              .
            </span>
          ) : (
            <>
              to{" "}
              <span class="keep">
                <Key type="submit" text="log in" />.
              </span>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
