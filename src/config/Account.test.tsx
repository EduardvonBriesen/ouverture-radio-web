// @vitest-environment jsdom
// The log-in fields, in a sentence: wrong when sent, lit and told why; right as typed after.
// Invited: a password, the invitation accepted with it.

import {afterEach, expect, test, vi} from "vite-plus/test";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/preact";
import {Account, HandleStart, Join, Live, askHandle} from "./Account";
import {invite} from "../api/invite";
import {listeners} from "../api/listeners";

const login = vi.fn(async () => ({}));
const acceptInvite = vi.fn(async () => ({}));
vi.mock("@netlify/identity", () => ({
  getUser: async () => null,
  onAuthChange: () => () => {},
  login: (...args: unknown[]) => login(...(args as [])),
  acceptInvite: (...args: unknown[]) => acceptInvite(...(args as [])),
  logout: async () => {},
}));

// the page's API and the account: their calls seen, nothing started
const changeSettings = vi.fn(async (change: object) => change);
const joinAsGuest = vi.fn();
vi.mock("@api", () => ({changeSettings: (change: object) => changeSettings(change)}));
vi.mock("../api/account", () => ({joinAsGuest: () => joinAsGuest()}));

afterEach(() => {
  cleanup();
  Object.assign(listeners, {handle: "", offline: false});
  vi.clearAllMocks();
});

test("wrong fields lit with their error, nothing sent; right, signed in", async () => {
  render(<Account />);
  const email = screen.getByPlaceholderText("email");
  fireEvent.input(email, {target: {value: "not-an-email"}});
  fireEvent.click(screen.getByText("log in"));
  await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("true"));
  expect(email.closest("p")!.textContent).toBe("With  and , you cannot log in, that's not an email address."); // the fields' values no text
  expect(screen.getByPlaceholderText("password").getAttribute("aria-invalid")).toBe("true");
  expect(login).not.toHaveBeenCalled();

  fireEvent.input(email, {target: {value: "me@example.com"}});
  await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("false"));
  fireEvent.input(screen.getByPlaceholderText("password"), {
    target: {value: "secret"},
  });
  fireEvent.click(screen.getByText("log in"));
  await waitFor(() => expect(login).toHaveBeenCalledWith("me@example.com", "secret"));
});

test("the login refused: said why; sent twice at once, one login", async () => {
  let refuse = (_error: Error) => {};
  login.mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)));
  render(<Account />);
  const email = screen.getByPlaceholderText("email");
  fireEvent.input(email, {target: {value: "me@example.com"}});
  fireEvent.input(screen.getByPlaceholderText("password"), {target: {value: "wrong"}});
  await waitFor(() => expect((email as HTMLInputElement).value).toBe("me@example.com"));
  fireEvent.submit(email.closest("form")!);
  fireEvent.submit(email.closest("form")!);
  expect(login).toHaveBeenCalledTimes(1);
  refuse(new Error("Invalid login"));
  await waitFor(() => expect(email.closest("p")!.textContent).toContain("you cannot log in, invalid login."));
});

test("invited: a sentence, a password of 8 characters at least typed the same twice, then accepted", async () => {
  localStorage.clear();
  invite.value = "the-token";
  render(<Join />);
  expect(screen.queryByPlaceholderText("name")).toBeNull(); // the config's
  const password = screen.getByPlaceholderText("password");
  const confirm = screen.getByPlaceholderText("again");
  const sentence = password.closest("p")!;
  expect(sentence.textContent).toBe("Set a  and type it  to log in."); // the fields' values no text
  fireEvent.input(password, {target: {value: "short"}});
  fireEvent.click(screen.getByText("log in"));
  await waitFor(() =>
    expect(sentence.textContent).toBe("Set a  and type it , sorry but a password needs 8 characters at least."),
  );
  expect(password.getAttribute("aria-invalid")).toBe("true");
  expect(acceptInvite).not.toHaveBeenCalled();

  fireEvent.input(password, {target: {value: "long enough"}});
  fireEvent.input(confirm, {target: {value: "long enougj"}});
  await waitFor(() => expect(sentence.textContent).toContain("sorry but the two are not the same."));
  fireEvent.input(confirm, {target: {value: "long enough"}});
  fireEvent.click(await screen.findByText("log in"));
  await waitFor(() => expect(acceptInvite).toHaveBeenCalledWith("the-token", "long enough"));
  await waitFor(() => expect(invite.value).toBeNull());
  expect(changeSettings).not.toHaveBeenCalled();
});

test("invited, a handle in this browser: greeted by it", () => {
  localStorage.setItem("radio-web-listener", JSON.stringify({handle: "Ana"}));
  invite.value = "the-token";
  render(<Join />);
  expect(screen.getByPlaceholderText("password").closest("p")!.textContent).toBe(
    "Hi there Ana, set a  and type it  to log in.",
  );
  localStorage.clear();
  invite.value = null;
});

test("first here: anonymous, asked no more; a handle, a setting of this browser's, on the maps", async () => {
  localStorage.clear();
  expect(await askHandle()).toBe(true);
  const skipped = vi.fn();
  render(<HandleStart onDone={skipped} />);
  fireEvent.click(screen.getByText("anonymous"));
  expect(skipped).toHaveBeenCalled();
  expect(changeSettings).not.toHaveBeenCalled();
  expect(await askHandle()).toBe(false);
  cleanup();

  const done = vi.fn();
  render(<HandleStart onDone={done} />);
  const field = screen.getByLabelText("Your name on the others' maps"); // the config's sentence
  expect(field.closest("p")!.textContent).toBe("Set your  or stay anonymous."); // its keys in it
  fireEvent.input(field, {target: {value: "a b"}});
  expect(field.closest("p")!.textContent).toBe("Hi there , sorry but a name can only have letters, digits and _.");
  fireEvent.input(field, {target: {value: "Ana"}});
  expect(field.closest("p")!.textContent).toBe("Hi there , please enter.");
  fireEvent.click(screen.getByText("enter")); // kept by enter, not the pause
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(changeSettings).toHaveBeenCalledWith({handle: "Ana"});
  expect(joinAsGuest).toHaveBeenCalled();
});

test("online as: the handle kept once the typing stops, its capitals kept; wrong, not kept, said why", async () => {
  render(<Live />);
  const field = screen.getByLabelText("Your name on the others' maps");
  expect(field.closest("p")!.textContent).toBe("You should add a  to show on the map."); // none yet
  fireEvent.input(field, {target: {value: "a b"}});
  expect(field.closest("p")!.textContent).toBe("You cannot go as , a name can only have letters, digits and _."); // the field's value is no text
  fireEvent.input(field, {target: {value: "Ed"}});
  expect(field.closest("p")!.textContent).toBe("You cannot go as ."); // "You cannot go as Ed."
  fireEvent.input(field, {target: {value: "EdV"}});
  expect(changeSettings).not.toHaveBeenCalled(); // still typing
  expect(screen.getByLabelText("Your name on the others' maps")).toBe(field); // the same field: typed on, not lost
  await waitFor(() => expect(changeSettings).toHaveBeenCalledWith({handle: "EdV"}), {timeout: 2000});
  expect(changeSettings).toHaveBeenCalledTimes(1); // "a b" and "Ed" (reserved): never
  expect(joinAsGuest).toHaveBeenCalled();
});

test("online as: with a handle, a key; pressed, offline (the handle kept)", async () => {
  listeners.handle = "EdV";
  render(<Live />);
  fireEvent.click(screen.getByText("online"));
  expect(changeSettings).toHaveBeenCalledWith({offline: true});
  listeners.offline = true; // the setting, back (browser.ts)
  expect((await screen.findByText("offline")).closest("button")!.getAttribute("aria-pressed")).toBe("false");
  expect(screen.queryByLabelText("Your name on the others' maps")).toBeNull(); // "You're offline on the map."
});
