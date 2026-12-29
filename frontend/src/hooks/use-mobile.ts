import { useSyncExternalStore } from "react";
const mobile = () => matchMedia("(max-width: 767px)");
function subscribe(fn: () => void) {
  const media = mobile();
  media.addEventListener("change", fn);
  return () => media.removeEventListener("change", fn);
}
export function useIsMobile() {
  return useSyncExternalStore(
    subscribe,
    () => mobile().matches,
    () => false,
  );
}
