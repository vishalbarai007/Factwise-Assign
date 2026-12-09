import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { UserRole } from "./clinical";

export const SESSION_COOKIE_NAME = "qward_session_v1";

export interface StaffSession {
  name: string;
  staffId: string;
  role: UserRole;
  department: string;
}

export interface DummyCredential {
  name: string;
  staffId: string;
  password: string;
  role: UserRole;
  roleLabel: string;
  department: string;
  scopeSummary: string;
}

export const DUMMY_CREDENTIALS: DummyCredential[] = [
  {
    name: "Nurse Riya Kapoor",
    staffId: "NRS-101",
    password: "nurse123",
    role: "NURSE",
    roleLabel: "Nurse",
    department: "Ward Nursing Rounds",
    scopeSummary: "Log daily patient temperatures (1/day) across all 74 rooms.",
  },
  {
    name: "Dr. Arjun Sen",
    staffId: "DOC-201",
    password: "doctor123",
    role: "DOCTOR",
    roleLabel: "Doctor",
    department: "Infectious Disease Attending",
    scopeSummary:
      "Review temp-logged patients, record treatment notes, approve 3-day fever-free discharges.",
  },
  {
    name: "Dr. Meera Nair",
    staffId: "ADM-301",
    password: "admin123",
    role: "ADMIN",
    roleLabel: "Admin / Head Doctor",
    department: "Facility Operations & Quality",
    scopeSummary:
      "Complete doctor-approved discharges, manage 74-bed admissions, monitor 15% mortality benchmark.",
  },
];

function getSessionSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "qward-local-basic-auth-secret-2026"
  );
}

function signPayload(encodedPayload: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function encodeSessionToken(session: StaffSession): string {
  const encoded = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function decodeSessionToken(token: string | undefined): StaffSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = signPayload(encoded);

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as StaffSession;
    if (
      !parsed ||
      typeof parsed.name !== "string" ||
      typeof parsed.staffId !== "string" ||
      (parsed.role !== "NURSE" &&
        parsed.role !== "DOCTOR" &&
        parsed.role !== "ADMIN")
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyBasicCredentials(input: {
  name: string;
  staffId: string;
  password: string;
  role: UserRole;
}): { ok: true; session: StaffSession } | { ok: false; error: string } {
  const cleanName = input.name.trim();
  const cleanId = input.staffId.trim().toUpperCase();
  const cleanPassword = input.password;

  if (cleanName.length < 2) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!cleanId) {
    return { ok: false, error: "Please enter your Staff ID." };
  }
  if (!cleanPassword) {
    return { ok: false, error: "Please enter your password." };
  }

  const matched = DUMMY_CREDENTIALS.find(
    (cred) => cred.staffId.toUpperCase() === cleanId
  );

  if (!matched) {
    return {
      ok: false,
      error:
        "Staff ID not recognized. Use one of the demo IDs (NRS-101, DOC-201, or ADM-301).",
    };
  }

  if (matched.role !== input.role) {
    return {
      ok: false,
      error: `Staff ID ${matched.staffId} is registered under the ${matched.roleLabel} role, not ${input.role}.`,
    };
  }

  if (matched.password !== cleanPassword) {
    return {
      ok: false,
      error: "Incorrect password for this Staff ID. Check the demo credentials panel.",
    };
  }

  return {
    ok: true,
    session: {
      name: cleanName,
      staffId: matched.staffId,
      role: matched.role,
      department: matched.department,
    },
  };
}

export async function getServerSession(): Promise<StaffSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return decodeSessionToken(token);
}
