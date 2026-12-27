// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** Text color for a deadline: red after it has passed, orange in the last three days. */
export const deadlineColor = (daysLeft: number) => (daysLeft < 0 ? "text-flag" : daysLeft <= 3 ? "text-wait" : "");

/** The same colors, with bold text when a color applies. */
export const boldDeadline = (daysLeft: number) => deadlineColor(daysLeft) && `font-bold ${deadlineColor(daysLeft)}`;
