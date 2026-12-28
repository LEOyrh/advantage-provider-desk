// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { PlainPage } from "@/components/plain-page";

export default function NotFound() {
  return (
    <PlainPage title="Page not found">
      <p className="mt-3">There is no page at this address. Check the address for typing errors, or start again from the home page.</p>
      <Link href="/" className="btn mt-5 inline-block no-underline">
        Go to the home page
      </Link>
    </PlainPage>
  );
}
