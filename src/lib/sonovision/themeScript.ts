import { STORAGE_KEY } from "./prefsStorage";

/**
 * Runs before first paint so the saved theme / contrast is applied without a flash.
 * Kept tiny and defensive: storage can be blocked, and JSON can be corrupt.
 */
export const THEME_BOOTSTRAP = `(function(){try{var r=document.documentElement,p={};try{p=JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_KEY,
)})||"{}")||{}}catch(e){}if(p.theme==="light"||p.theme==="dark")r.setAttribute("data-theme",p.theme);var hc=typeof p.highContrast==="boolean"?p.highContrast:window.matchMedia&&matchMedia("(prefers-contrast: more)").matches;r.setAttribute("data-contrast",hc?"more":"off")}catch(e){}})();`;
