// In the setup (the browser build): signed in (Netlify Identity), the notes,
// favorites and settings are the same on every device signed in
// (api/account.ts sends them); the
// email and SIGN OUT. Signed out, the email and password, to sign in or up
// (a new account: confirmed by the link in its email first).
// The fields checked (TanStack Form, Zod) when sent, then as typed: a field
// wrong lit red, what is wrong under it.

import "./Account.css";
import {useEffect, useState} from "preact/hooks";
import {getUser, login, logout, onAuthChange, signup, type User} from "@netlify/identity";
import {revalidateLogic, useForm, type AnyFieldApi} from "@tanstack/react-form";
import {z} from "zod/mini";
import {Key} from "../ui/Key";

// a function, not a constant: made at the top, the Pi's build would keep it (and Zod)
const schema = () =>
  z.object({
    email: z.email("not an email address"),
    password: z.string().check(z.minLength(1, "the password, please")),
  });

/** A field's first error, or "". */
const errorOf = (field: AnyFieldApi) => (field.state.meta.errors[0] as {message?: string} | undefined)?.message ?? "";

export function Account() {
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState({text: "", error: false});
  useEffect(() => {
    void getUser().then(setUser);
    return onAuthChange((_event, user) => setUser(user));
  }, []);

  const form = useForm({
    defaultValues: {email: "", password: ""},
    validationLogic: revalidateLogic(),
    validators: {onDynamic: schema()},
    onSubmitMeta: {up: false},
    onSubmit: async ({value: {email, password}, meta}) => {
      setMessage({text: "", error: false});
      try {
        if (meta.up) {
          const created = await signup(email, password);
          if (!created.confirmedAt)
            setMessage({text: "confirm with the link in your email, then sign in", error: false});
        } else {
          await login(email, password);
        }
      } catch (error) {
        setMessage({text: String(error instanceof Error ? error.message : error).toLowerCase(), error: true});
      }
    },
  });

  if (user)
    return (
      <p class="account">
        <span class="account-user">{user.email}</span>
        <Key text="SIGN OUT" onClick={() => void logout()} />
      </p>
    );
  return (
    <form
      class="account"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="email">
        {field => (
          <span class="account-field">
            {/* text, not email: an email field tells no caret's place (ui/Caret.tsx) */}
            <input
              class="field"
              id="account-email"
              type="text"
              inputmode="email"
              placeholder="email"
              autocomplete="email"
              autocapitalize="off"
              spellcheck={false}
              value={field.state.value}
              onInput={e => field.handleChange(e.currentTarget.value)}
              onBlur={field.handleBlur}
              aria-invalid={!!errorOf(field)}
              aria-describedby="account-email-error"
            />
            <span class="account-error" id="account-email-error">
              {errorOf(field)}
            </span>
          </span>
        )}
      </form.Field>
      <form.Field name="password">
        {field => (
          <span class="account-field">
            <input
              class="field"
              id="account-password"
              type="password"
              placeholder="password"
              autocomplete="current-password"
              value={field.state.value}
              onInput={e => field.handleChange(e.currentTarget.value)}
              onBlur={field.handleBlur}
              aria-invalid={!!errorOf(field)}
              aria-describedby="account-password-error"
            />
            <span class="account-error" id="account-password-error">
              {errorOf(field)}
            </span>
          </span>
        )}
      </form.Field>
      <span>
        <Key type="submit" text="SIGN IN" />
        <Key text="SIGN UP" onClick={() => void form.handleSubmit({up: true})} />
      </span>
      <span class={message.error ? "account-message account-error" : "account-message"} role="status">
        {message.text}
      </span>
    </form>
  );
}
