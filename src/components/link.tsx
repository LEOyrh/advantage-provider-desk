// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ComponentProps } from "react";
import NextLink from "next/link";

/**
 * A link inside the app, without prefetching. App pages are rendered on request, so prefetching gains nothing and
 * caused more than thirty requests on every page load or save. The docs are static and benefit from prefetching, so
 * they use the original link.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
