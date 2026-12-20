// @vitest-environment jsdom
// The log-in fields, shown by "log in": wrong when sent, lit and told why; right as typed after.
// Invited: a password, the invitation accepted with it.

import {afterEach, expect, test, vi} from "vite-plus/test";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/preact";
import {Account, Join} from "./Account";
import {invite} from "../api/invite";

const login = vi.fn(async () => ({}));
const acceptInvite = vi.fn(async () => ({}));
vi.mock("@netlify/identity", () => ({
  getUser: async () => null,
  onAuthChange: () => () => {},
  login: (...args: unknown[]) => login(...(args as [])),
  acceptInvite: (...args: unknown[]) => acceptInvite(...(args as [])),
  logout: async () => {},
}));

afterEach(cleanup);

test("wrong fields lit with their error, nothing sent; right, signed in", async () => {
  render(<Account />);
  expect(screen.queryByPlaceholderText("email")).toBeNull(); // shown by "log in"
  fireEvent.click(screen.getByText("log in"));
  const email = screen.getByPlaceholderText("email");
  fireEvent.input(email, {target: {value: "not-an-email"}});
  fireEvent.click(screen.getByText("LOG IN"));
  await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("true"));
  expect(screen.getByText("not an email address")).toBeTruthy();
  expect(screen.getByPlaceholderText("password").getAttribute("aria-invalid")).toBe("true");
  expect(login).not.toHaveBeenCalled();

  fireEvent.input(email, {target: {value: "me@example.com"}});
  await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("false"));
  fireEvent.input(screen.getByPlaceholderText("password"), {
    target: {value: "secret"},
  });
  fireEvent.click(screen.getByText("LOG IN"));
  await waitFor(() => expect(login).toHaveBeenCalledWith("me@example.com", "secret"));
});

test("invited: a handle no one has, a password of 8 characters at least typed the same twice; accepted, the handle claimed", async () => {
  invite.value = "the-token";
  let taken = true;
  const fetch = vi.fn(async (url: string, init?: RequestInit) =>
    init?.method === "PUT"
      ? Response.json({handle: "ana", hidden: false})
      : Response.json({free: !taken && url === "api/handle?name=ana"}),
  );
  vi.stubGlobal("fetch", fetch);
  render(<Join />);
  const handle = screen.getByPlaceholderText("HANDLE");
  fireEvent.input(handle, {target: {value: "a b"}});
  const password = screen.getByPlaceholderText("PASSWORD");
  const confirm = screen.getByPlaceholderText("CONFIRM PASSWORD");
  fireEvent.input(password, {target: {value: "short"}});
  fireEvent.click(screen.getByText("JOIN"));
  await waitFor(() => expect(screen.getByText("8 characters at least")).toBeTruthy());
  expect(acceptInvite).not.toHaveBeenCalled();

  fireEvent.input(password, {target: {value: "long enough"}});
  fireEvent.input(confirm, {target: {value: "long enougj"}});
  fireEvent.click(screen.getByText("JOIN"));
  await waitFor(() => expect(screen.getByText("not the same")).toBeTruthy());
  expect(acceptInvite).not.toHaveBeenCalled();

  expect(screen.getByText("2 to 20 of a-z, 0-9 and _")).toBeTruthy();

  fireEvent.input(handle, {target: {value: "@Ana"}});
  fireEvent.input(confirm, {target: {value: "long enough"}});
  fireEvent.click(screen.getByText("JOIN"));
  await waitFor(() => expect(screen.getByText("that handle is taken")).toBeTruthy());
  expect(acceptInvite).not.toHaveBeenCalled();

  taken = false;
  fireEvent.click(screen.getByText("JOIN"));
  await waitFor(() => expect(acceptInvite).toHaveBeenCalledWith("the-token", "long enough"));
  await waitFor(() => expect(invite.value).toBeNull());
  expect(fetch).toHaveBeenCalledWith("api/handle", {method: "PUT", body: '{"handle":"@Ana"}'});
  vi.unstubAllGlobals();
});
