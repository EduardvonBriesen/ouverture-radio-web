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
// The fields checked (TanStack Form, Zod) when sent, then as typed: a field
// wrong lit red, what is wrong at its right (in a sentence: at its end).

import "./Account.css";
import "../ui/StartScreen.css"; // Join, HandleStart: a page of its own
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
// a sentence's end: "…, you cannot log in, that's not an email address."
const email = () => z.email("that's not an email address");
const password = () => z.string().check(z.minLength(1, "the password is missing"));
const newPassword = () => z.string().check(z.minLength(8, "a password needs 8 characters at least"));

/** A field's first error, or "". */
const errorOf = (field: AnyFieldApi) => (field.state.meta.errors[0] as {message?: string} | undefined)?.message ?? "";

/** A form's field in a sentence, as wide as it; what is wrong said at the
 * sentence's end. */
function Field({
  field,
  placeholder,
  ...props
}: {
  field: AnyFieldApi;
  placeholder: string;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      class="field live-field"
      id={`account-${field.name}`}
      value={field.state.value}
      onInput={e => field.handleChange(e.currentTarget.value)}
      onBlur={field.handleBlur}
      aria-invalid={!!errorOf(field)}
      placeholder={placeholder}
      aria-describedby="account-error"
      style={{width: `${(String(field.state.value) || placeholder).length}ch`}}
      {...props}
    />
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
    <>
      <form
        class="account"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void signIn.handleSubmit();
        }}
      >
        {/* one sentence, its fields in it, "log in" (as Enter) sending them;
            what is wrong at its end, as the handle's (Live) */}
        <p>
          With{" "}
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
          </signIn.Field>{" "}
          and{" "}
          <span class="keep">
            <signIn.Field name="password">
              {field => <Field field={field} type="password" placeholder="password" autocomplete="current-password" />}
            </signIn.Field>
            ,
          </span>{" "}
          {/* the first wrong field's error, else the login's */}
          <signIn.Subscribe
            selector={({fieldMeta: {email, password}}) =>
              ((email?.errors[0] ?? password?.errors[0]) as {message?: string} | undefined)?.message ?? ""
            }
          >
            {(wrong: string) => {
              const said = wrong || message.text;
              // wrong: "you cannot log in, why", the why red
              return (
                <>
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
                </>
              );
            }}
          </signIn.Subscribe>
        </p>
        <p>If you do not have a login, reach out to ED.</p>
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
  const join = useForm({
    defaultValues: {password: "", confirm: ""},
    validationLogic: revalidateLogic(),
    validators: {
      // the same twice: no typing mistake in a password nobody has seen
      onDynamic: z
        .object({
          password: newPassword(),
          confirm: z.string(),
        })
        .check(
          z.refine(({password, confirm}) => password === confirm, {
            error: "the two are not the same",
            path: ["confirm"],
          }),
        ),
    },
    onSubmit: async ({value}) => {
      setMessage("");
      try {
        await acceptInvite(invite.value!, value.password);
        invite.value = null;
      } catch (error) {
        setMessage(failure(error).text);
      }
    },
  });
  useEffect(() => document.querySelector<HTMLInputElement>(".join .field")?.focus(), []);
  return (
    <div class="start join">
      <form
        class="account"
        noValidate
        onInput={() => setMessage("")} // typed on: "log in" again, the failure gone
        onSubmit={e => {
          e.preventDefault();
          void join.handleSubmit();
        }}
      >
        <p class="config-line">
          {stored ? (
            <>
              Hi there <span class="keep">{stored},</span> set a{" "}
            </>
          ) : (
            "Set a "
          )}
          <join.Field name="password">
            {field => <Field field={field} type="password" placeholder="password" autocomplete="new-password" />}
          </join.Field>{" "}
          and type it {/* the first wrong field's error, else the invitation's */}
          <join.Subscribe
            selector={({fieldMeta: {password, confirm}}) =>
              ((password?.errors[0] ?? confirm?.errors[0]) as {message?: string} | undefined)?.message ?? ""
            }
          >
            {(wrong: string) => (
              <>
                <span class="keep">
                  <join.Field name="confirm">
                    {field => <Field field={field} type="password" placeholder="again" autocomplete="new-password" />}
                  </join.Field>
                  {wrong || message ? "," : ""}
                </span>{" "}
                {wrong || message ? (
                  <span role="status">
                    sorry but{" "}
                    <span class="account-error" id="account-error">
                      {wrong || message}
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
              </>
            )}
          </join.Subscribe>
        </p>
      </form>
    </div>
  );
}
