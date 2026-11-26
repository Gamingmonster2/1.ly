/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

export function corsHeaders(origin = "*"): Record<string, string> {
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization",
    "access-control-max-age": "86400",
  };
}

export function json(data: unknown, status = 200, origin = "*"): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...corsHeaders(origin),
    },
  });
}

export function preflight(origin = "*"): Response {
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

/** Accept Arabic/Latin letters, digits, @ . _ - and turn spaces into dashes. */
export function normalizeId(value: string, max = 64): string | null {
  const id = value
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (id.length < 3 || id.length > max) return null;
  if (!/^[\p{L}\p{N}@._-]+$/u.test(id)) return null;
  return id;
}

/** Room IDs are derived from two normalized user IDs, so they need more room. */
export function safeRoomId(value: string): string | null {
  return normalizeId(value, 160);
}
