// In the config (the browser build): signed in (Netlify Identity), the notes,
// favorites and settings are the same on every device signed in
// (api/account.ts sends them); the email and LOG OUT, the handle the others
// see on their maps (api/listeners.ts) and ON THE MAP to be shown or not. Signed out, a line
// saying so, its "log in" showing the email and password to log in with.
// Accounts are by invitation only (ask ED): its link
// (Netlify's invitation email) opens a page of its own for a handle and a password, to JOIN with (Join).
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
import {changeProfile, handleFree, listeners} from "../api/listeners";
import {asHandle, handleError} from "../lib/listeners";
import {Key} from "../ui/Key";

// functions, not constants: made at the top, the Pi's build would keep them (and Zod)
const email = () => z.email("not an email address");
const password = () => z.string().check(z.minLength(1, "the password, please"));
const handle = () =>
  z.string().check(z.refine(typed => !handleError(asHandle(typed)), {error: "2 to 20 of a-z, 0-9 and _"}));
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
        <Handle />
      </>
    );
  const status = (
    <span class={message.error ? "account-message account-error" : "account-message"} role="status">
      {message.text}
    </span>
  );
  return (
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
  );
}

/** Signed in: the handle the others see on their maps, SAVE; ON THE MAP lit
 * while this user is shown there (off: listening unseen, the handle kept). */
function Handle() {
  const [message, setMessage] = useState({text: "", error: false});
  const form = useForm({
    defaultValues: {handle: listeners.handle},
    validationLogic: revalidateLogic(),
    validators: {onDynamic: z.object({handle: handle()})},
    onSubmit: async ({value}) => {
      const wrong = await changeProfile({handle: value.handle});
      setMessage(wrong ? {text: wrong, error: true} : {text: "saved", error: false});
    },
  });
  // the user's handle, come after the form was made
  useEffect(() => form.reset({handle: listeners.handle}), [listeners.handle]);
  return (
    <form
      class="account"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      {!listeners.handle && <p>Choose a handle, to be seen on the others' maps.</p>}
      <form.Field name="handle">
        {field => (
          <Field
            field={field}
            type="text"
            placeholder="handle"
            autocomplete="username"
            autocapitalize="off"
            spellcheck={false}
          />
        )}
      </form.Field>
      <span>
        <Key type="submit" text="SAVE" />
        <Key
          text="ON THE MAP"
          aria-pressed={!listeners.hidden}
          onClick={async () => {
            const wrong = await changeProfile({hidden: !listeners.hidden});
            setMessage({text: wrong, error: !!wrong});
          }}
        />
      </span>
      <span class={message.error ? "account-message account-error" : "account-message"} role="status">
        {message.text}
      </span>
    </form>
  );
}

/** Invited (the invitation's link: api/account.ts): a page of its own, over
 * the rest as POWER's (ui/StartScreen.tsx), a handle (one no one has) and a
 * password for the account and JOIN; accepted, the handle claimed, signed in (onAuthChange) and gone. App.tsx shows it. */
export function Join() {
  const [message, setMessage] = useState({text: "", error: false});
  const join = useForm({
    defaultValues: {handle: "", password: "", confirm: ""},
    validationLogic: revalidateLogic(),
    validators: {
      // the same twice: no typing mistake in a password nobody has seen
      onDynamic: z
        .object({handle: handle(), password: newPassword(), confirm: z.string()})
        .check(z.refine(({password, confirm}) => password === confirm, {error: "not the same", path: ["confirm"]})),
    },
    onSubmit: async ({value}) => {
      setMessage({text: "", error: false});
      try {
        if (!(await handleFree(asHandle(value.handle)))) return setMessage({text: "that handle is taken", error: true});
        await acceptInvite(invite.value!, value.password);
        // taken meanwhile, or lost: chosen again in the config
        const wrong = await changeProfile({handle: value.handle});
        if (wrong) console.warn("handle:", wrong);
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
