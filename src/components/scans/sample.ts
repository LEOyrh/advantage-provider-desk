// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
export interface Sample {
  id: string;
  title: string;
  hard: string;
  width: number;
  height: number;
  asked: number;
  source: { who: string; link: string; rights: string } | null;
  /** The correct values of the page, with the label people know each one by. */
  truth: { field: string; label: string; value: string | null }[];
  file: { name: string; link: string } | null;
}
