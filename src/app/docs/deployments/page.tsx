// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { listDeployments, type Deployment } from "@/db/deployments";
import { DocFrame } from "@/docs/frame";
import { DOC_PAGES, REPOSITORY } from "@/docs/nav";

const page = DOC_PAGES.find((p) => p.path === "deployments")!;

export const metadata: Metadata = { title: page.title, description: page.about };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

async function deployments(): Promise<Deployment[] | null> {
  try {
    return await listDeployments(await getDb());
  } catch (error) {
    console.error("The deployment history could not be read.", error);
    return null;
  }
}

export default async function DeploymentsPage() {
  const list = await deployments();
  return (
    <DocFrame page={page} headings={[]}>
      <h1>Deployments</h1>
      <p>
        Each row is one production release, starting with version 0.3.0. The last step of the build adds the row just before the version goes live. Rolling back to an older version does not add a row, and rows cannot be edited or removed. The{" "}
        <Link href="/docs/changelog">changelog</Link> describes what changed in each version. Times are US Central.
      </p>
      {list === null ? (
        <p>The deployment history is not available right now. Try again in a minute.</p>
      ) : list.length === 0 ? (
        <p>There are no deployments to show. A copy running on your own computer does not record any.</p>
      ) : (
        <div className="doc-table" tabIndex={0} role="group" aria-label="Table">
          <table>
            <thead>
              <tr>
                <th>Live since</th>
                <th>Version</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {list.map((d) => (
                <tr key={d.id}>
                  <td className="whitespace-nowrap">{when.format(new Date(d.deployedAt))}</td>
                  <td>{d.version}</td>
                  <td>
                    {d.message?.split("\n")[0] ?? "No message"}
                    {d.commit && (
                      <>
                        {" "}
                        <a href={`${REPOSITORY}/commit/${d.commit}`}>
                          <code>{d.commit.slice(0, 7)}</code>
                        </a>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DocFrame>
  );
}
