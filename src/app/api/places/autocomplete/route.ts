import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Address search is being configured. Please try again shortly." }, { status: 503 });
  }

  let body: { input?: unknown; sessionToken?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid address search request." }, { status: 400 });
  }

  const input = typeof body.input === "string" ? body.input.trim().slice(0, 250) : "";
  const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : "";
  if (input.length < 3 || !/^[A-Za-z0-9_-]{20,36}$/.test(sessionToken)) {
    return NextResponse.json({ error: "Enter at least three characters to search." }, { status: 400 });
  }

  try {
    const response = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text",
      },
      body: JSON.stringify({
        input,
        includedRegionCodes: ["in"],
        languageCode: "en",
        regionCode: "IN",
        sessionToken,
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("Google Places autocomplete failed:", response.status);
      return NextResponse.json({ error: "Google address search is temporarily unavailable." }, { status: 502 });
    }

    const data = await response.json();
    const suggestions = (data.suggestions || [])
      .map((entry: { placePrediction?: { placeId?: string; text?: { text?: string } } }) => ({
        placeId: entry.placePrediction?.placeId || "",
        text: entry.placePrediction?.text?.text || "",
      }))
      .filter((entry: { placeId: string; text: string }) => entry.placeId && entry.text)
      .slice(0, 5);

    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("Google Places autocomplete request error:", error);
    return NextResponse.json({ error: "Google address search is temporarily unavailable." }, { status: 502 });
  }
}
