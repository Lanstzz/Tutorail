export function isServiceOrigin(candidateUrl: string, serviceOrigin: string): boolean {
  try {
    return new URL(candidateUrl).origin === serviceOrigin;
  } catch {
    return false;
  }
}

export function isServiceApiRequest(candidateUrl: string, serviceOrigin: string): boolean {
  try {
    const parsed = new URL(candidateUrl);
    return parsed.origin === serviceOrigin && parsed.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}
