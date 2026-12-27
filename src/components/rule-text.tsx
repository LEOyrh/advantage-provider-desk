// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Requirement } from "@/domain/policy";
import { STRENGTH_HELP } from "@/guide/texts";

/** What a rule says, where it comes from, and how binding it is. */
export const RuleText = ({ rule }: { rule: Requirement["rules"][number] }) => (
  <>
    {rule.text}{" "}
    <span className="text-soft">
      {rule.cite} (<span data-help={STRENGTH_HELP[rule.strength]}>{rule.strength}</span>)
    </span>
  </>
);
