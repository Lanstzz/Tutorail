import type { TutorailBridge } from "../shared/contracts/desktop-bridge";

declare global {
  interface Window {
    readonly tutorail?: TutorailBridge;
  }
}
