"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LogoutButton() {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleLogout() {
    setErrorMessage(null);
    setIsPending(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include"
      });

      if (!response.ok) {
        setErrorMessage("Could not sign out. Please try again.");
        return;
      }

      router.push("/login");
      router.refresh();
    } catch {
      setErrorMessage("Network error while signing out. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button
        variant="outline"
        onClick={handleLogout}
        disabled={isPending}
        className="h-9 gap-1.5 px-3.5 text-xs"
      >
        <LogOut className="h-3.5 w-3.5" />
        {isPending ? "Signing out..." : "Sign out"}
      </Button>
      {errorMessage ? (
        <p role="alert" className="text-xs text-red-600">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
