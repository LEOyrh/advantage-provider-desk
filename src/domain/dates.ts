// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** Calendar dates as YYYY-MM-DD text. Deadlines here are counted in days, so time zones stay out of it. */

const DAY = 86_400_000;
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toText = (time: number) => new Date(time).toISOString().slice(0, 10);

export const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toTime(value)) && toText(toTime(value)) === value;

export const addDays = (date: string, days: number) => toText(toTime(date) + days * DAY);

export const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY);

export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Months as a single number, so 2024-03 minus 2023-12 is 3. */
export const monthIndex = (yearMonth: string) => {
  const [year, month] = yearMonth.split("-").map(Number);
  return year * 12 + (month - 1);
};

/** The day it is in Oklahoma. Something done at eight in the evening is not done tomorrow. */
export const dayIn = (now: Date) => {
  const part = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
};

/** For people to read. Text that is not a date is shown as it is. */
export const longDate = (date: string) =>
  isDate(date) ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(toTime(date)) : date;

export const monthName = (yearMonth: string) =>
  new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(toTime(`${yearMonth}-01`));
