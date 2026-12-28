// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { plural } from "@/domain/labels";
import { COUNTIES, MAP } from "@/geo/counties";

/** Darker shades mean more providers. Each county also shows its number, so the shade is never the only information. */
const NONE = "#e4ecec";
const STEPS = [
  { from: 4, fill: "#00706f", ink: "#ffffff", says: "4 or more" },
  { from: 2, fill: "#5cc9c6", ink: "#1a1a2d", says: "2 or 3" },
  { from: 1, fill: "#bfeae7", ink: "#1a1a2d", says: "1" },
];
const stepFor = (count: number) => STEPS.find(({ from }) => count >= from);

/**
 * Map of Oklahoma with the number of providers in each county. Selecting a county filters the page, and selecting it
 * again clears the filter.
 */
export function CountyMap({ counts, chosen, linkTo }: { counts: ReadonlyMap<string, number>; chosen: string | null; linkTo: (county: string | null) => string }) {
  return (
    <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="group" aria-label="Map of the counties of Oklahoma with the number of providers in each" className="block h-auto w-full">
      {COUNTIES.map(({ name, at: [x, y], path }) => {
        const count = counts.get(name) ?? 0;
        const step = stepFor(count);
        const says = `${name} County: ${count === 0 ? "no providers" : plural(count, "provider")}`;
        if (!step) return <path key={name} d={path} fill={NONE} stroke="#ffffff" strokeWidth={2} data-help={says} />;
        return (
          <Link key={name} href={linkTo(name === chosen ? null : name)} scroll={false} aria-label={says} aria-current={name === chosen ? "true" : undefined} data-help={says} className="county">
            <path d={path} fill={step.fill} stroke="#ffffff" strokeWidth={2} />
            <text x={x} y={y} dy="0.36em" textAnchor="middle" fill={step.ink} className="text-[17px] font-bold max-sm:hidden">
              {count}
            </text>
          </Link>
        );
      })}
      {COUNTIES.filter(({ name }) => name === chosen).map(({ name, path }) => (
        <path key={name} d={path} fill="none" stroke="#1a1a2d" strokeWidth={4} strokeLinejoin="round" pointerEvents="none" />
      ))}
    </svg>
  );
}

export function MapKey() {
  return (
    <ul aria-label="Providers in a county" className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">
      {[{ fill: NONE, says: "none" }, ...[...STEPS].reverse()].map(({ fill, says }) => (
        <li key={says} className="flex items-center gap-2">
          <span aria-hidden className="size-4 rounded-sm border border-line" style={{ background: fill }} />
          {says}
        </li>
      ))}
    </ul>
  );
}
