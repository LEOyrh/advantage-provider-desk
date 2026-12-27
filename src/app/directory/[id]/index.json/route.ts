// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { siteAddress } from "@/server/desk";
import { serve } from "../serve";

/** The index that lists the directory's other files. A plan with many providers would need several. */
export async function GET(request: Request, { params }: RouteContext<"/directory/[id]/index.json">) {
  const { id } = await params;
  return serve(request, id, () => ({ provider_urls: [`${siteAddress}/directory/${id}/providers.json`] }));
}
