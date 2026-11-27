"use strict";

(() => {
  const header = document.querySelector(".site-header");
  if (!header) return;

  header.innerHTML = `
    <div class="header-inner">
      <a class="brand" href="/" aria-label="Undokai 2026 home"><img src="/assets/undokai-logo.webp" width="398" height="202" alt="Undokai 2026"></a>
      <div class="header-controls">
        <a class="results-link" href="/results.html">View results</a>
        <div class="header-menu" data-music-playing="false">
          <button class="header-menu-toggle" type="button" aria-label="Music controls" aria-controls="music-panel" aria-expanded="false" hidden>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 9h4l5-4v14l-5-4H3z"/>
              <path class="music-waves" d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>
              <path class="music-muted" d="m16 10 5 5m0-5-5 5"/>
            </svg>
          </button>
          <div class="header-panel music-controls" id="music-panel" role="group" aria-label="Music controls" hidden>
            <button class="music-toggle" type="button" aria-label="Background music" aria-pressed="false">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 9h4l5-4v14l-5-4H3z"/>
                <path class="music-waves" d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>
                <path class="music-muted" d="m16 10 5 5m0-5-5 5"/>
              </svg>
            </button>
            <input class="music-volume" type="range" min="0" max="100" value="12" aria-label="Music volume">
          </div>
        </div>
        <div class="header-menu">
          <button class="header-menu-toggle" type="button" aria-label="Language" aria-controls="language-panel" aria-expanded="false" hidden>
            <span class="language-menu-label" aria-hidden="true">EN</span>
          </button>
          <div class="header-panel language-toggle" id="language-panel" role="group" aria-label="Language" hidden>
            <button type="button" lang="en" data-language="en" aria-pressed="true">English</button>
            <button type="button" lang="ja" data-language="ja" aria-pressed="false">日本語</button>
          </div>
        </div>
      </div>
    </div>`;
  header.querySelector(".brand").href = header.dataset.homeHref ?? "/";
  if (location.pathname === "/results.html") header.querySelector(".results-link").setAttribute("aria-current", "page");
  const autoplay = header.dataset.musicAutoplay === "true";
  header.insertAdjacentHTML("afterend", `<audio id="background-music" src="/assets/Driftveil%20City%208%20Bit%20Remix.m4a" preload="${autoplay ? "metadata" : "none"}" data-autoplay="${autoplay}" loop hidden></audio>`);

  const phoneLayout = matchMedia("(max-width: 650px)");
  const triggers = header.querySelectorAll(".header-menu-toggle");
  const musicVolume = header.querySelector(".music-volume");
  let openTrigger = null;

  function closeMenu(restoreFocus = false) {
    if (!openTrigger) return;
    const trigger = openTrigger;
    openTrigger = null;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus();
  }

  triggers.forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const wasOpen = openTrigger === trigger;
      closeMenu();
      if (!wasOpen) {
        openTrigger = trigger;
        trigger.setAttribute("aria-expanded", "true");
      }
    });
    trigger.parentElement.addEventListener("focusout", (event) => {
      if (openTrigger === trigger && event.relatedTarget && !trigger.parentElement.contains(event.relatedTarget)) {
        closeMenu();
      }
    });
    trigger.hidden = false;
  });

  document.addEventListener("click", (event) => {
    if (!openTrigger) return;
    if (!openTrigger.parentElement.contains(event.target)) closeMenu();
    else if (event.target.closest("[data-language]")) closeMenu(true);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && openTrigger) closeMenu(true);
  });
  function updateLayout() {
    closeMenu();
    musicVolume.setAttribute("aria-orientation", phoneLayout.matches ? "vertical" : "horizontal");
  }
  updateLayout();
  phoneLayout.addEventListener("change", updateLayout);
})();
