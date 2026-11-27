"use strict";

// The home page and the podium use the same repeating pixel-art track.
function paintTrack(track) {
  const tile = document.createElement("canvas");
  tile.width = 48;
  tile.height = 36;
  const ctx = tile.getContext("2d");
  if (!ctx) return;
  const fill = (color, x, y, width, height) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  fill("#8fca6a", 0, 0, 48, 3);
  fill("#a4d77c", 0, 0, 48, 1);
  for (let x = 0; x < 48; x += 8) fill("#79b45a", x + 3, 1, 2, 1);
  for (let x = 0; x < 48; x += 12) {
    fill("#fff7e6", x, 3, 6, 2);
    fill("#e35d3a", x + 6, 3, 6, 2);
  }
  fill("#d9673f", 0, 5, 48, 31);
  for (let i = 0; i < 70; i++) fill(i % 2 ? "#c95a35" : "#e5784d", (i * 29 + 7) % 48, 6 + ((i * 17) % 29), 1, 1);
  [13, 21, 29].forEach((y) => fill("#fff1d6", 0, y, 48, 1));
  fill("#b9512f", 0, 35, 48, 1);
  track.style.backgroundImage = "url(" + tile.toDataURL() + ")";
}
