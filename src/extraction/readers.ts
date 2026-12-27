// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { claude, gateway, type PageReader } from "./scan";

export type Step = "first" | "second";

/**
 * The two models that read each page. They come from different companies, because a second reading helps only if it
 * makes different mistakes. Both still misread the blurred license in the same way, so a person checks any value that
 * only the two models support.
 */
export const readersFor = (signIn = process.env.VERCEL_OIDC_TOKEN): Record<Step, PageReader> => ({
  first: claude({ model: "claude-haiku-5-5", name: "Claude Haiku 5.5", price: { in: 0.1, out: 0.5 } }),
  second: gateway({ model: "nvidia/nemotron-3.5-super-vl", name: "Nemotron 3.5 Super VL", from: "NVIDIA", price: { in: 0.2, out: 0.5 } }, signIn),
});

/** The display name of a model. A model that is no longer in use is shown by its id. */
export function readerOf(model: string): Pick<PageReader, "name" | "from" | "price"> {
  return Object.values(readersFor()).find((reader) => reader.model === model) ?? { name: model, from: "", price: { in: 0, out: 0 } };
}
