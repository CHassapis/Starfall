import { useEffect, useState } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { hasNewBuild, isLoadFailure } from "@/lib/new-build";

/**
 * What the router shows instead of a page: for an address that leads nowhere, a page whose files could not be loaded,
 * and an error while drawing one. Plain links and a reload, so it works whatever is broken.
 */
export function ErrorPage() {
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  const unloaded = !missing && isLoadFailure(error);
  const [asked, setAsked] = useState(false);

  // after an update this tab asks for files that are gone: load the site again, at the address it was going to
  useEffect(() => {
    if (!unloaded) return;
    let current = true;
    void hasNewBuild().then((is) => (is ? window.location.reload() : current && setAsked(true)));
    return () => {
      current = false;
    };
  }, [unloaded]);

  if (unloaded && !asked)
    return (
      <main role="status" className="p-12 text-center text-muted-foreground">
        <Spinner className="mx-auto mb-2 size-6" />
        Loading the page again…
      </main>
    );

  const [title, text] = missing
    ? ["There is no page here", "The address may have a typing mistake in it, or what it led to is gone."]
    : unloaded
      ? ["This page could not be loaded", "Check your connection, then try again. What you saved is safe."]
      : ["Something went wrong on this page", "What you saved is safe. Loading the page again usually helps."];
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold tracking-wide">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      <div className="flex justify-center gap-2">
        {!missing && <Button onClick={() => window.location.reload()}>Try again</Button>}
        <Button variant={missing ? "default" : "outline"} asChild>
          <a href="/">Home</a>
        </Button>
      </div>
      {!missing && !unloaded && (
        <details className="text-left text-sm text-muted-foreground">
          <summary className="cursor-pointer text-center">Details for a report</summary>
          <p className="mt-2 break-words rounded-md border bg-muted/30 p-3 font-mono text-xs">{error instanceof Error ? `${error.name}: ${error.message}` : isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : String(error)}</p>
        </details>
      )}
    </main>
  );
}
