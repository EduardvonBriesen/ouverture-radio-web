// @vitest-environment jsdom
// The sign-in fields: wrong when sent, lit and told why; right as typed after.

import {expect, test, vi} from "vite-plus/test";
import {fireEvent, render, screen, waitFor} from "@testing-library/preact";
import {Account} from "./Account";

const login = vi.fn(async () => ({}));
vi.mock("@netlify/identity", () => ({
  getUser: async () => null,
  onAuthChange: () => () => {},
  login: (...args: unknown[]) => login(...(args as [])),
  signup: async () => ({}),
  logout: async () => {},
}));

test("wrong fields lit with their error, nothing sent; right, signed in", async () => {
  render(<Account />);
  fireEvent.click(screen.getByText("SIGN IN"));
  const email = screen.getByPlaceholderText("EMAIL");
  fireEvent.input(email, {target: {value: "not-an-email"}});
  fireEvent.click(screen.getByText("SIGN IN"));
  await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("true"));
  expect(screen.getByText("NOT AN EMAIL ADDRESS")).toBeTruthy();
  expect(screen.getByPlaceholderText("PASSWORD").getAttribute("aria-invalid")).toBe("true");
  expect(login).not.toHaveBeenCalled();

  fireEvent.input(email, {target: {value: "me@example.com"}});
  await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("false"));
  fireEvent.input(screen.getByPlaceholderText("PASSWORD"), {target: {value: "secret"}});
  fireEvent.click(screen.getByText("SIGN IN"));
  await waitFor(() => expect(login).toHaveBeenCalledWith("me@example.com", "secret"));
});
