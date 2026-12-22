// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { OpenLetter } from "@/components/letter";

export const metadata: Metadata = { title: "Your invitation" };

export default function Invite() {
  return <OpenLetter />;
}
