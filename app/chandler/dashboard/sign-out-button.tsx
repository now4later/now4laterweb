"use client";

import { signOut } from "next-auth/react";

export default function SignOutButton() {
  return <button className="secondary-button" onClick={() => signOut({ callbackUrl: "/login" })}>Sign out</button>;
}
