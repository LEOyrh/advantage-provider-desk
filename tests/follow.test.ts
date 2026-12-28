// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
// @vitest-environment happy-dom
import { act, createElement, useEffect, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Follow } from "@/components/follow";

/** The open item of a file stays in the address, so the page still shows it after a signature or a switch to another person. */

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
});

const at = (address: string) => window.history.replaceState(null, "", new URL(address, "http://localhost:3000").href);
const here = () => window.location.pathname + window.location.search + window.location.hash;
/** What the server does after each click: it sends the panel again, with the item it chose. */
const show = (watch: string) => act(async () => root.render(createElement(Follow, { watch } as ComponentProps<typeof Follow>, "the evidence")));

describe("the open item in the address", () => {
  it("is added when a file is opened without one", async () => {
    at("/cases/marsh");
    await show("application");
    expect(here()).toBe("/cases/marsh?line=application");
  });

  it("is added again after a switch to another person, which opens the file without it", async () => {
    at("/cases/tillery?line=license%3Amuskogee");
    await show("license:muskogee");
    at("/cases/tillery");
    await show("license:muskogee");
    expect(here()).toBe("/cases/tillery?line=license%3Amuskogee");
  });

  it("changes to the item on the page if the address names one that is not in the file", async () => {
    at("/cases/marsh?line=nothing");
    await show("npi");
    expect(here()).toBe("/cases/marsh?line=npi");
  });

  it("keeps the rest of the address and adds no step to the back button", async () => {
    at("/cases/fenwick#decision");
    const steps = window.history.length;
    await show("license:riverside");
    expect(here()).toBe("/cases/fenwick?line=license%3Ariverside#decision");
    expect(window.history.length).toBe(steps);
  });

  it("waits for the router, which starts after it on a new page", async () => {
    at("/cases/marsh");
    const heard: unknown[] = [];
    const Router = ({ children }: { children?: ReactNode }) => {
      useEffect(() => {
        const real = window.history.replaceState.bind(window.history);
        vi.spyOn(window.history, "replaceState").mockImplementation((state, unused, url) => {
          heard.push(url);
          real(state, unused, url);
        });
      }, []);
      return children;
    };
    await act(async () => root.render(createElement(Router, null, createElement(Follow, { watch: "application" } as ComponentProps<typeof Follow>, "the evidence"))));
    expect(heard).toEqual(["/cases/marsh?line=application"]);
    expect(here()).toBe("/cases/marsh?line=application");
  });

  it("leaves an address alone that has it already", async () => {
    at("/cases/kessler?line=discipline");
    const change = vi.spyOn(window.history, "replaceState");
    await show("discipline");
    await show("discipline");
    expect(change).not.toHaveBeenCalled();
  });
});
