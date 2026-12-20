import { NextResponse } from "next/server";

// The former demo endpoint let an anonymous browser mark an enquiry as paid.
// Keep the route temporarily so older clients receive an explicit response,
// but do not accept or record payment status from the browser.
export async function POST() {
  return NextResponse.json(
    { ok: false, error: "Demo payments are disabled. Secure checkout is being configured." },
    { status: 410 },
  );
}
