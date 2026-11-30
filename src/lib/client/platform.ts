interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

/** iPhone, iPad and iPod, including an iPad that reports a Mac desktop user agent (MacIntel with a touch screen). */
export function isIosDevice(nav: NavigatorLike): boolean {
  if (/iPhone|iPad|iPod/i.test(nav.userAgent ?? "")) return true;
  return nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
}

/**
 * iOS only offers the video camera for `<input type="file" accept="audio/*" capture>`,
 * and a page over plain HTTP cannot record in the browser either: so on iOS in a
 * non-secure context there is no way to attach a voice note, and the button is hidden.
 */
export function voiceNoteUnavailable(nav: NavigatorLike, secureContext: boolean): boolean {
  return !secureContext && isIosDevice(nav);
}
