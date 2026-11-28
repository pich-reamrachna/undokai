# Undokai 2026 Game Rules

This site contains the landing page and guides for Typhoon Race, Beanbag Toss, Centipede Race, and Dondarm Slerk Cher. The scorekeeper can share results from the organizer’s computer over the event network. It has no package dependencies.

## Preview locally

Run `node preview.cjs` from the project folder and open http://localhost:8000. The preview supports seeking in the game videos.

## Publish live results on Vercel

1. Connect a free Upstash Redis database to the Vercel project. Use the production REST credentials named `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. Add `SCOREKEEPER_PASSWORD` as a sensitive production environment variable. Deploy this version once so Vercel picks up the functions and settings.
3. On the deployed site, open `/scorekeeper/` and sign in as `organizer` with your password. Use **Save private preview** and **Open private preview** to check the results. Click **Activate results** to make scores available through **View results** in the participant site header. **Deactivate results** restores the waiting message and retains your private preview.

The browser keeps a local draft while you enter scores. In the deployed scorekeeper, click **Save draft** at any time to share even an unfinished scorecard. The last shared draft opens automatically. Open scorekeepers refresh the shared scores automatically while their local scores have no unsaved edits. If the shared scores change while you have unsaved edits, refreshing the page opens the latest shared draft. Saving the shared draft is separate from activating results.

## Share live results on the event network

Connect the organizer’s computer and participant devices to the same network. In PowerShell, run these commands from the project folder. The first port is for the organizer and the second is for participants.

```powershell
$scorekeeperSecret = Read-Host "Organizer password" -AsSecureString
$env:SCOREKEEPER_PASSWORD = [System.Net.NetworkCredential]::new("", $scorekeeperSecret).Password
node preview.cjs 54811 8080 --event
```

1. Open [the organizer page](http://localhost:54811/scorekeeper/) on your computer. Sign in as `organizer` with the password you entered. Use the same browser and address throughout the event so your draft stays available.
2. Enter finish places for Typhoon Race and Centipede Race, basket counts for Beanbag Toss, and the outcome of each of the 10 sets per round for Dondarm Slerk Cher. Select **No winner** if the set ends without a winner. Enter the official tiebreaker placements when prompted.
3. Share the read-only participant link printed for your Wi-Fi or Ethernet adapter. Keep the preview running. Before publication, participants see a waiting message.
4. Use **Save private preview** to check the finished scores. Click **Activate results** to release them, or **Deactivate results** to hide them again. The participant page offers **Show results** when scores are active. Private and public snapshots survive a restart.

Test the participant link from a second device on the venue network before the event. The network and computer firewall need to allow devices to connect to the participant port, and guest Wi-Fi may keep devices isolated. In local event mode, the participant link is served by the organizer’s computer.

For practice, run the regular preview without `--event`. **Save draft** makes a checkpoint that opens automatically the next time you open the scorekeeper in that browser. Practice and event snapshots are stored separately. Local snapshots and credentials are excluded from Git and Vercel deployments.

## Deploy on Vercel

1. Use this repository as the Vercel project source.
2. Import that repository as a new Vercel project. Select **Other** if asked for a framework. The included `vercel.json` sets the output directory to `dist` and skips installation and build.
3. Deploy. Append `#typhoon-race`, `#beanbag-toss`, `#centipede-race`, or `#dondarm-slerk-cher` to the deployed homepage URL to open a guide directly.

Alternatively, run `vercel --prod` from the project folder with the Vercel CLI.

## How the code is organised

- `dist/guide.js` holds the shared parts: the home page and its game cards, the pixel-art helpers, the clickable step cards, the top-view panel with its speed buttons, and page switching.
- `dist/typhoon.js`, `dist/beanbag.js`, `dist/centipede.js`, and `dist/dondarm.js` each hold one game’s step cards and top view. Each file registers its page with `registerGuide()`.
- Each game page has a `<section>` in `dist/index.html` with the intro, video, How to play, and Rules.

## Update the game guide

- Edit the `games` array at the top of `dist/guide.js` to update game names. Give a game an `href` to make its card a link. Cards without one show as "Coming soon".
- Edit the `steps` array in a game's file to update its "How to play" cards. Click a card to play or pause it. Each card keeps its progress during the visit and resets when you open the guide again.
- Each top-view animation starts from the beginning when you open its guide. It plays while on screen and pauses when scrolled away. Its **Slower / Faster** buttons step through the speeds in the `speeds` array (0.25× to 3×). Edit the captions in the corresponding game script. The shared animation team names and colors are in `teams` in `dist/guide.js`.
- Edit the **Rules** and **Points** sections of each page in `dist/index.html` for the full rules. Remove items from **To be announced** once they are decided.
- Keep Japanese copy in `dist/translations.js` in sync when editing the English text. Use `japaneseFormatted` for lines with emphasized numbers or other inline formatting.

## Videos

- Typhoon Race: the clip is `dist/assets/typhoon-race.mp4`. The video’s `data-src` is loaded when the guide opens. Update the length label if you replace the clip.
- Beanbag Toss: the clip is `dist/assets/bean-bag.mp4`, played by a `<video>` tag in the Beanbag Toss section of `dist/index.html`. To swap it, replace the file (keep it short, ideally an MP4 under ~20 MB) and update the length label (`0:08`) above the player.
- Centipede Race: the clip is `dist/assets/centipede.mp4`, played by a `<video>` tag in the Centipede Race section of `dist/index.html`. Update the length label if you replace the clip.
- Dondarm Slerk Cher: the clip is `dist/assets/dondarm-slerk-cher (1).mp4`. The video’s `data-src` is loaded when the guide opens. Update the length label if you replace the clip.
- Google Photos links can't be shown inside the page (Google blocks it). Download the video from Google Photos and add it to `dist/assets` instead.
- A game clip unloads when you leave its page and starts from the beginning when you reopen it.
