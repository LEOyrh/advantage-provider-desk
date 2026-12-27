// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** The text color of a deadline: red when it has passed, orange from three days before. */
export const deadlineColor = (daysLeft: number) => (daysLeft < 0 ? "text-flag" : daysLeft <= 3 ? "text-wait" : "");

/** The same, and in bold when it has a color. */
export const boldDeadline = (daysLeft: number) => deadlineColor(daysLeft) && `font-bold ${deadlineColor(daysLeft)}`;
