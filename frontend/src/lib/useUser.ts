"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type User } from "./api";

/** The logged-in user; sends the browser to /login when there is none. */
export function useUser(): User | null {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    api.me().then(setUser).catch(() => router.replace("/login"));
  }, [router]);
  return user;
}
