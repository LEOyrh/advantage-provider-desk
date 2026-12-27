// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";

export interface Head {
  name: string;
  /** A Tailwind width class. Columns without one share the remaining width. */
  width?: string;
  /** Help text for the column heading. */
  help?: string;
}

/**
 * A table that scrolls sideways on a small screen. `className` sets its minimum width, and the children are the rows.
 */
export function Table({ heads, className, children }: { heads: Head[]; className: string; children: ReactNode }) {
  return (
    <div className="sheet mt-3 overflow-x-auto">
      <table className={`w-full ${className} text-left`}>
        <thead className="border-b border-line text-soft">
          <tr>
            {heads.map(({ name, width, help }) => (
              <th key={name} data-help={help} className={`${width ? `${width} ` : ""}px-4 py-2 font-normal`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
