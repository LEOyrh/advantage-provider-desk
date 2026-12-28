// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

type Anime = typeof import("animejs");

/**
 * Plays an animation once, when `root` scrolls into view. It returns a function that stops it and puts everything back.
 * `play` can return a function too, for what the library doesn't put back itself.
 *
 * The page is complete without it: the animation library loads only when it is needed, and it never loads for people
 * who have asked their system for less motion.
 */
export function playInView(root: Element, play: (anime: Anime) => void | (() => void)): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  let stopped = false;
  let putBack = () => {};
  const watcher = new IntersectionObserver(
    async ([entry]) => {
      if (!entry.isIntersecting) return;
      watcher.disconnect();
      const anime = await import("animejs").catch(() => null);
      if (stopped || !anime) return;
      let after: void | (() => void);
      const scope = anime.createScope({ root: root as HTMLElement }).add(() => {
        after = play(anime);
      });
      putBack = () => {
        scope.revert();
        after?.();
      };
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  watcher.observe(root);
  return () => {
    stopped = true;
    watcher.disconnect();
    putBack();
  };
}
