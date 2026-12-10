import { useEffect } from "react";
import { takeGoogleResult } from "../account";
import { useToast } from "./toast";

const DONE: Record<string, string> = {
  new: "Welcome to Whizard! Your account is ready.",
  linked: "Google account linked. You can sign in with it now.",
};

/**
 * Coming back from Google, the server adds `?google=` or `?google_error=` to the page it returns
 * to. This shows what happened, once, and tidies the address.
 */
export function GoogleResult() {
  const toast = useToast();
  useEffect(() => {
    const result = takeGoogleResult();
    if (!result) return;
    if ("error" in result) toast.show({ title: result.error, status: "error", duration: 8000 });
    else if (DONE[result.ok]) toast.show({ title: DONE[result.ok], status: "success" });
  }, [toast]);
  return null;
}
