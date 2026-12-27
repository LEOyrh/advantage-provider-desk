// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** A sample page on "Read a scan". */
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
  /** The provider file this page can be added to. */
  file: { name: string; link: string } | null;
}
