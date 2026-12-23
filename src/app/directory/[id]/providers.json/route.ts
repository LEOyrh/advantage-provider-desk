// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { serve } from "../serve";

/** Every provider whom members can find, with the places where they see them. */
export async function GET(request: Request, { params }: RouteContext<"/directory/[id]/providers.json">) {
  return serve(request, (await params).id, (records) => records);
}
