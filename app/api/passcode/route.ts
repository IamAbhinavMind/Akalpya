import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/server/http";

const BodySchema = z.object({ passcode: z.string().min(1) });

export async function POST(request: Request) {
  const required = process.env.APP_PASSCODE;
  if (!required) {
    return NextResponse.json({ ok: true });
  }

  const { data, error } = await parseBody(request, BodySchema);
  if (error) return error;

  if (data.passcode !== required) {
    return apiError(401, "invalid_passcode", "Incorrect passcode.", "Check the passcode with the exam coordinator and try again.");
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set("parakh_passcode", required, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return res;
}
