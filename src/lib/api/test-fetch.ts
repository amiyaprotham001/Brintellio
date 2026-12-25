export function logicalApiPathFetch(fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const original = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
    let url: URL;
    try {
      url = new URL(original, typeof location === "undefined" ? "http://localhost" : location.origin);
    } catch {
      return fetcher(input, init);
    }
    if (!url.pathname.startsWith("/api/backend/v1/")) return fetcher(input, init);

    url.pathname = url.pathname.replace("/api/backend/v1/", "/api/v1/");
    const emptyQuery = original.split("#", 1)[0]?.endsWith("?") ?? false;
    if (emptyQuery) url.search = "?";
    const logicalInput = input instanceof Request
      ? new Request(url, input)
      : input instanceof URL
        ? url
        : original.startsWith("/") ? `${url.pathname}${url.search || (emptyQuery ? "?" : "")}${url.hash}` : url.href;
    return fetcher(logicalInput, init);
  };
}
