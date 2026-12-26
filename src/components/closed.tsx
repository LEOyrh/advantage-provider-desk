// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";

/** In place of any page that needs an account, while the site has no way to send the confirmation email. */
export function Closed() {
  return (
    <>
      <h1>Accounts are not open yet</h1>
      <p className="mt-3">
        For now, you can <Link href="/">try the demo</Link> without an account.
      </p>
    </>
  );
}
