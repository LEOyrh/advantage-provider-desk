// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";

export interface Head {
  name: string;
  /** A Tailwind class. Without one, the column takes its share of what is left. */
  width?: string;
  /** Shown when someone points at the name. */
  help?: string;
}

/** A table on a white sheet that scrolls sideways on a small screen. `className` says how narrow it can get. The rows are the children. */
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
