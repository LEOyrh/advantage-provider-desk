// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * A bill that a PRC program received from an outside provider. It names no patient, because the health plan's answer
 * doesn't depend on one.
 */
export interface PrcClaim {
  id: string;
  npi: string;
  provider: string;
  placeId: string;
  careOn: string;
}

/**
 * Fictional claims for the PRC page. The first one can be paid, the second waits until someone compares a name, the
 * third changes when monthly monitoring finds a suspended license, and the health plan doesn't know the fourth provider.
 */
export const PRC_CLAIMS: PrcClaim[] = [
  { id: "PRC-1001", npi: "1990000094", provider: "Grace Lindqvist", placeId: "heartland", careOn: "2026-12-08" },
  { id: "PRC-1002", npi: "1990000053", provider: "James Calloway", placeId: "heartland", careOn: "2026-12-17" },
  { id: "PRC-1003", npi: "1990000078", provider: "Lena Hartwell", placeId: "claremore", careOn: "2026-12-28" },
  { id: "PRC-1004", npi: "1990000607", provider: "Warren Tibbs", placeId: "heartland", careOn: "2026-12-03" },
];
