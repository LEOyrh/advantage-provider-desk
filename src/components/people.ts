// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Person } from "@/domain/types";

/** Looks up the name of one of these people by id. An id that is not among them is shown as it is. */
export const nameIn = (people: Person[]) => (id: string) => people.find((p) => p.id === id)?.name ?? id;
