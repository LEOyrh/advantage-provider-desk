// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** The parts of Tesseract that start its thread. The package has no types for them. */

declare module "tesseract.js/src/worker/node/spawnWorker.js" {
  export default function spawnWorker(options: { workerPath: string }): import("node:worker_threads").Worker;
}

declare module "tesseract.js/src/worker/node/defaultOptions.js" {
  const options: { workerPath: string };
  export default options;
}
