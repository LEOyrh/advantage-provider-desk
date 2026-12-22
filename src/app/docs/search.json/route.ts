// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { searchIndex } from "@/docs/read";

export const dynamic = "force-static";

export const GET = () => Response.json(searchIndex());
