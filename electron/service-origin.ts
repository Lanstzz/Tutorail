function parseUrl(candidateUrl: string): URL | undefined {
  try {
    return new URL(candidateUrl);
  } catch {
    return undefined;
  }
}

export function isServiceOrigin(candidateUrl: string, serviceOrigin: string): boolean {
  return parseUrl(candidateUrl)?.origin === serviceOrigin;
}

export function isServiceApiRequest(candidateUrl: string, serviceOrigin: string): boolean {
  const parsed = parseUrl(candidateUrl);
  return (
    parsed !== undefined &&
    parsed.origin === serviceOrigin &&
    parsed.pathname.startsWith("/api/")
  );
}
