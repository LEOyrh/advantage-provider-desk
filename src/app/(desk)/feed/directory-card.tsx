// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { DAYS_TO_PUBLISH } from "@/domain/directory";

/**
 * The size of the member directory and links to its two public files. `fileId` is null for a workspace that belongs to
 * an account, because those have no public files.
 */
export function DirectoryCard({ providers, locations, fileId }: { providers: number; locations: number; fileId: string | null }) {
  return (
    <section className="sheet p-5">
      <h2>Member directory</h2>
      <p className="mt-2">
        {providers} providers at {locations} locations. A medical group
        is not counted separately, because its doctors are counted. Medicare allows {DAYS_TO_PUBLISH} days to update the directory after a
        change, and this app updates it immediately.
      </p>
      {fileId === null ? (
        <p className="mt-2 text-soft">Your own workspace does not have a public file.</p>
      ) : (
        <p className="mt-2">
          <a href={`/directory/${fileId}/index.json`} target="_blank" rel="noreferrer">
            Index file for Medicare
          </a>
          <br />
          <a href={`/directory/${fileId}/providers.json`} target="_blank" rel="noreferrer">
            Provider directory file
          </a>
        </p>
      )}
    </section>
  );
}
