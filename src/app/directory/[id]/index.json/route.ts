// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { siteAddress } from "@/server/desk";
import { serve } from "../serve";

/** Where the other files are. A plan with many providers has many of them. */
export async function GET(request: Request, { params }: RouteContext<"/directory/[id]/index.json">) {
  const { id } = await params;
  return serve(request, id, () => ({ provider_urls: [`${siteAddress}/directory/${id}/providers.json`] }));
}
