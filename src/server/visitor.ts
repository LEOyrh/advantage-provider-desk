// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import "server-only";
import { headers } from "next/headers";
import { addressMark } from "./workspace";

export async function visitorMark(): Promise<string | null> {
  // Vercel sets this header itself and discards any value the visitor sent. It is missing when the app runs locally.
  const address = (await headers()).get("x-forwarded-for");
  return address && addressMark(address);
}
