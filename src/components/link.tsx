// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ComponentProps } from "react";
import NextLink from "next/link";

/**
 * A link inside the app. Next.js asks the server about every page a link leads to as soon as the link is on screen. These
 * pages are made when somebody opens them, so asking early gives nothing, and it was more than thirty requests each time a page loaded or something was saved.
 * The docs are finished pages that load early for real, so they use the original.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
