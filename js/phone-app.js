// Alleen op de telefoon (laptop en tablet: niets). Laadt in de <head> van index.html en editor.html.
// - Het spel is als app op het beginscherm te zetten (app.webmanifest; de iPhone gebruikt de apple-regels in de pagina).
// - html.no-fs: de knop Fullscreen kan hier niets (iPhone) of is niet nodig (al geopend als app): css/phone.css verbergt hem.
(() => {
  if (!matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) > 600) return;
  const app = navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
  if (app || !document.fullscreenEnabled) document.documentElement.classList.add("no-fs");
  if (navigator.standalone) document.documentElement.classList.add("ios-app"); // ruimte voor het streepje onderaan (--home)
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = "app.webmanifest?v=293";
  document.head.append(link);
})();
