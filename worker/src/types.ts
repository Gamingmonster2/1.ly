/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ROOMS: DurableObjectNamespace;
  APP_ORIGIN: string;
  MAX_MESSAGE_BYTES: string;
  // Added in Phase 4/6, not used yet:
  TURN_KEY_ID?: string;
  TURN_API_TOKEN?: string;
  FIREBASE_PROJECT_ID?: string;
}

export type ClientFrame =
  | { type: "hello"; userId: string }
  | {
      type: "message";
      id?: string;
      roomId: string;
      sender: string;
      body: string;
      kind?: "text" | "buzz";
    }
  | { type: "read"; id: string; by: string }
  | { type: "ping" };

export interface StoredMessage {
  [key: string]: string | number | null;
  id: string;
  sender: string;
  body: string;
  kind: string;
  ts: number;
  read_by: string | null;
}
