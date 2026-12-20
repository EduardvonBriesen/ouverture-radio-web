// In the config (the browser build): signed in (Netlify Identity), the notes,
// favorites and settings are the same on every device signed in
// (api/account.ts sends them); the email and LOG OUT. Signed out, a line
// saying so, its "log in" showing the email and password to log in with.
// Accounts are by invitation only (ask ED): its link
// (Netlify's invitation email) opens a page of its own for a handle and a password, to JOIN with (Join).
// The handle the others see on their maps (a setting, anyone's, the same as
// another's if they like: api/listeners.ts), signed in or out (then kept in
// this browser only): a sentence of the config's (Live). First here, signed
// out: a page of its own asking for it, or SKIP (HandleStart).
// The fields checked (TanStack Form, Zod) when sent, then as typed: a field
// wrong lit red, what is wrong at its right.

import "./Account.css";
import "../ui/StartScreen.css"; // Join: a page of its own, as POWER's
import {useEffect, useState} from "preact/hooks";
import type {InputHTMLAttributes} from "preact";
import {acceptInvite, getUser, login, logout, onAuthChange, type User} from "@netlify/identity";
import {revalidateLogic, useForm, type AnyFieldApi} from "@tanstack/react-form";
import {z} from "zod/mini";
import {invite} from "../api/invite";
import {changeSettings} from "@api";
import {joinAsGuest} from "../api/account";
import {listeners} from "../api/listeners";
import {load, loadSettings} from "../lib/stored";
import {RESERVED_HANDLE, asHandle, handleError} from "../lib/listeners";
import {Key} from "../ui/Key";

// functions, not constants: made at the top, the Pi's build would keep them (and Zod)
const email = () => z.email("not an email address");
const password = () => z.string().check(z.minLength(1, "the password, please"));
const handle = () =>
  z.string().check(
    z.refine(typed => !handleError(asHandle(typed)), {
      error: issue => handleError(asHandle(String(issue.input))),
    }),
  );
const newPassword = () => z.string().check(z.minLength(8, "8 characters at least"));

/** A field's first error, or "". */
const errorOf = (field: AnyFieldApi) => (field.state.meta.errors[0] as {message?: string} | undefined)?.message ?? "";

/** A form's field, what is wrong with it at its right. */
function Field({field, ...props}: {field: AnyFieldApi} & InputHTMLAttributes<HTMLInputElement>) {
  const id = `account-${field.name}`;
  return (
    <span class="account-field">
      <input
        class="field"
        id={id}
        value={field.state.value}
        onInput={e => field.handleChange(e.currentTarget.value)}
        onBlur={field.handleBlur}
        aria-invalid={!!errorOf(field)}
        aria-describedby={`${id}-error`}
        {...props}
      />
      <span class="account-error" id={`${id}-error`}>
        {errorOf(field)}
      </span>
    </span>
  );
}

/** What went wrong, as the page says it: lower case. */
const failure = (error: unknown) => ({
  text: String(error instanceof Error ? error.message : error).toLowerCase(),
  error: true,
});

export function Account() {
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState({text: "", error: false});
  const [open, setOpen] = useState(false); // the fields shown
  useEffect(() => {
    if (open) document.getElementById("account-email")?.focus();
  }, [open]);
  useEffect(() => {
    void getUser().then(setUser);
    return onAuthChange((_event, user) => setUser(user));
  }, []);

  const signIn = useForm({
    defaultValues: {email: "", password: ""},
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({email: email(), password: password()}),
    },
    onSubmit: async ({value}) => {
      setMessage({text: "", error: false});
      await login(value.email, value.password).catch(error => setMessage(failure(error)));
    },
  });

  if (user)
    return (
      <>
        <p class="account">
          <span class="account-user">{user.email}</span>
          <Key text="LOG OUT" onClick={() => void logout()} />
        </p>
      </>
    );
  const status = (
    <span class={message.error ? "account-message account-error" : "account-message"} role="status">
      {message.text}
    </span>
  );
  return (
    <>
      <form
        class="account"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void signIn.handleSubmit();
        }}
      >
        <p>
          To save settings across browsers, <Key text="log in" aria-pressed={open} onClick={() => setOpen(!open)} />.
        </p>
        {open && (
          <>
            <signIn.Field name="email">
              {field => (
                // text, not email: an email field tells no caret's place (ui/Caret.tsx)
                <Field
                  field={field}
                  type="text"
                  inputmode="email"
                  placeholder="email"
                  autocomplete="email"
                  autocapitalize="off"
                  spellcheck={false}
                />
              )}
            </signIn.Field>
            <signIn.Field name="password">
              {field => <Field field={field} type="password" placeholder="password" autocomplete="current-password" />}
            </signIn.Field>
            <span>
              <Key type="submit" text="LOG IN" />
            </span>
            <p>Don't have a login? Reach out to ED.</p>
          </>
        )}
        {status}
      </form>
    </>
  );
}

const TYPED_MS = 800; // typing stopped this long: the handle kept

/** In the config: "You're online as ___ on the map." (none yet: "You should
 * add a ___ to show on the map."), the handle typed in its place, kept when the typing stops (wrong: not kept, "You cannot go
 * as ___: what is wrong.", a reserved word "You cannot go as ___."; empty:
 * unseen). With a handle, "online" a key, lit; pressed,
 * "offline" (unseen, the handle kept, the "as ___" gone: "You're offline on
 * the map."), and pressed again, online. */
export function Live() {
  const [typed, setTyped] = useState(listeners.handle);
  useEffect(() => setTyped(listeners.handle), [listeners.handle]); // another device's, signed in
  const typedHandle = asHandle(typed);
  const wrong = typedHandle ? handleError(typedHandle) : "";
  const cannot = wrong && !listeners.offline; // offline, no error said
  useEffect(() => {
    if (wrong || typedHandle === listeners.handle) return;
    const kept = setTimeout(() => {
      void changeSettings({handle: typedHandle});
      joinAsGuest(); // signed out, the first: on the maps now
    }, TYPED_MS);
    return () => clearTimeout(kept);
  }, [typedHandle, wrong]);
  // the handle typed in the sentence: not while offline with one (nothing to type)
  const field = !(listeners.handle && listeners.offline) && (
    <input
      class="field live-field"
      id="live-handle"
      type="text"
      value={typed}
      placeholder="handle"
      aria-label="Your handle on the others' maps"
      aria-invalid={!!cannot}
      aria-describedby="live-handle-error"
      style={{width: `${(typed || "handle").length}ch`}} // as wide as it: the sentence goes on after it
      onInput={e => setTyped(e.currentTarget.value)}
      autocomplete="username"
      autocapitalize="off"
      spellcheck={false}
    />
  );
  // the field in one place, the words around it changing (each as long before
  // it, 17 characters: the name where it was): typed on, not lost
  return (
    <p class="config-line">
      {cannot ? (
        "You cannot go as "
      ) : !listeners.handle ? (
        "You should add a "
      ) : (
        <>
          You're{" "}
          <Key
            text={listeners.offline ? "offline" : "online"}
            aria-pressed={!listeners.offline}
            onClick={() => void changeSettings({offline: !listeners.offline})}
          />
          {field && " as "}
        </>
      )}
      {field}
      {cannot ? (
        wrong === RESERVED_HANDLE ? (
          "." // a word kept for no one: no why ("You cannot go as ed.")
        ) : (
          <>
            , <span id="live-handle-error">{wrong}</span>.
          </>
        )
      ) : !listeners.handle ? (
        " to show on the map."
      ) : (
        " on the map."
      )}
    </p>
  );
}

const ASKED_KEY = "radio-web-handle-asked";

/** Ask for a handle first: never asked in this browser, no handle yet, not signed in, not invited. */
export const askHandle = async () =>
  !load(ASKED_KEY, false) && !loadSettings().handle && !invite.value && !(await getUser().catch(() => null));

/** First here, signed out: a page of its own as JOIN's (Join), a handle to
 * be seen by on the others' maps (kept in this browser), ENTER; or SKIP:
 * unseen, seeing none (a handle can be chosen in the config later). Asked once. */
export function HandleStart({onDone}: {onDone: () => void}) {
  const done = () => {
    localStorage.setItem(ASKED_KEY, "true");
    onDone();
  };
  const form = useForm({
    defaultValues: {handle: ""},
    validationLogic: revalidateLogic(),
    validators: {onDynamic: z.object({handle: handle()})},
    onSubmit: async ({value}) => {
      await changeSettings({handle: asHandle(value.handle)});
      joinAsGuest();
      done();
    },
  });
  useEffect(() => document.getElementById("account-handle")?.focus(), []);
  return (
    <div class="start join">
      <form
        class="account"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field name="handle">
          {field => (
            <Field
              field={field}
              type="text"
              placeholder="HANDLE"
              autocomplete="username"
              autocapitalize="off"
              spellcheck={false}
            />
          )}
        </form.Field>
        <span>
          <Key type="submit" text="ENTER" />
          <Key text="SKIP" onClick={done} />
        </span>
      </form>
    </div>
  );
}

/** Invited (the invitation's link: api/account.ts): a page of its own, over
 * the rest as POWER's (ui/StartScreen.tsx), a handle and a password for the
 * account and JOIN; accepted, signed in (onAuthChange: the handle, a setting
 * of this browser's, the account's then) and gone. App.tsx shows it. */
export function Join() {
  const [message, setMessage] = useState({text: "", error: false});
  const join = useForm({
    defaultValues: {handle: "", password: "", confirm: ""},
    validationLogic: revalidateLogic(),
    validators: {
      // the same twice: no typing mistake in a password nobody has seen
      onDynamic: z
        .object({
          handle: handle(),
          password: newPassword(),
          confirm: z.string(),
        })
        .check(
          z.refine(({password, confirm}) => password === confirm, {
            error: "not the same",
            path: ["confirm"],
          }),
        ),
    },
    onSubmit: async ({value}) => {
      setMessage({text: "", error: false});
      try {
        await changeSettings({handle: asHandle(value.handle)});
        await acceptInvite(invite.value!, value.password);
        invite.value = null;
      } catch (error) {
        setMessage(failure(error));
      }
    },
  });
  useEffect(() => document.getElementById("account-handle")?.focus(), []);
  return (
    <div class="start join">
      <form
        class="account"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void join.handleSubmit();
        }}
      >
        <join.Field name="handle">
          {field => (
            <Field
              field={field}
              type="text"
              placeholder="HANDLE"
              autocomplete="username"
              autocapitalize="off"
              spellcheck={false}
            />
          )}
        </join.Field>
        <join.Field name="password">
          {field => <Field field={field} type="password" placeholder="PASSWORD" autocomplete="new-password" />}
        </join.Field>
        <join.Field name="confirm">
          {field => <Field field={field} type="password" placeholder="CONFIRM PASSWORD" autocomplete="new-password" />}
        </join.Field>
        <span>
          <Key type="submit" text="JOIN" />
        </span>
        <span class={message.error ? "account-message account-error" : "account-message"} role="status">
          {message.text}
        </span>
      </form>
    </div>
  );
}
