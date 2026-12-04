import { isServiceApiRequest } from "./service-origin";

export const SERVICE_CAPABILITY_HEADER = "x-tutorail-capability";

export type RequestHeaders = Record<string, string | string[]>;

export function withServiceCapability(
  details: { url: string; requestHeaders: RequestHeaders },
  options: { serviceOrigin: string; serviceToken: string },
): RequestHeaders {
  if (!isServiceApiRequest(details.url, options.serviceOrigin)) {
    return details.requestHeaders;
  }

  return { ...details.requestHeaders, [SERVICE_CAPABILITY_HEADER]: options.serviceToken };
}
