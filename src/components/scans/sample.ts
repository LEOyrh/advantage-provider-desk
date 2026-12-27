// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** One of the sample pages that can be read on "Read a scan". */
export interface Sample {
  id: string;
  title: string;
  hard: string;
  width: number;
  height: number;
  /** How many values the readers are asked for. */
  asked: number;
  source: { who: string; link: string; rights: string } | null;
  /** What the page really says, by the name people know each value by. */
  truth: { field: string; label: string; value: string | null }[];
  /** The file this page can go into. */
  file: { name: string; link: string } | null;
}
