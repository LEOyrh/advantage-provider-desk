// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Person } from "@/domain/types";

/** Finds a person's name by id. Returns the id if the person isn't in the list. */
export const nameIn = (people: Person[]) => (id: string) => people.find((p) => p.id === id)?.name ?? id;
