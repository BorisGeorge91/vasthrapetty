import { NextResponse } from "next/server";

export const runtime = "nodejs";

type GoogleAddressComponent = { longText?: string; types?: string[] };

export async function POST(request: Request) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Address verification is being configured. Please try again shortly." }, { status: 503 });
  }

  let body: { placeId?: unknown; sessionToken?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid address selection." }, { status: 400 });
  }

  const placeId = typeof body.placeId === "string" ? body.placeId : "";
  const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : "";
  if (!/^[A-Za-z0-9_-]{5,256}$/.test(placeId) || !/^[A-Za-z0-9_-]{20,36}$/.test(sessionToken)) {
    return NextResponse.json({ error: "Please select an address suggestion again." }, { status: 400 });
  }

  try {
    const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
    url.searchParams.set("sessionToken", sessionToken);
    const response = await fetch(url, {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "id,formattedAddress,addressComponents,location",
      },
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("Google Place Details failed:", response.status);
      return NextResponse.json({ error: "We couldn't verify that address. Please choose another suggestion." }, { status: 502 });
    }

    const place = await response.json();
    const components: GoogleAddressComponent[] = place.addressComponents || [];
    const postcode = components.find(component => component.types?.includes("postal_code"))?.longText || "";

    if (!place.formattedAddress || typeof place.location?.latitude !== "number" || typeof place.location?.longitude !== "number") {
      return NextResponse.json({ error: "Google couldn't return a complete delivery location. Please choose another suggestion." }, { status: 422 });
    }

    return NextResponse.json({
      place: {
        placeId: place.id || placeId,
        formattedAddress: place.formattedAddress,
        latitude: place.location.latitude,
        longitude: place.location.longitude,
        postcode,
      },
    });
  } catch (error) {
    console.error("Google Place Details request error:", error);
    return NextResponse.json({ error: "Address verification is temporarily unavailable." }, { status: 502 });
  }
}
