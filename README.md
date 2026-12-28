# DM Corp Companion — Mode-1 Web App (`Cadence Engine v1.2`)

Reusable, buildless, static GitHub Pages companion app for **Mode-1 (AI Lead DM)** campaigns powered by **Cadence Engine v1.2** (**100% Pure `2d6`**, zero whispers/mail, zero local daemons).

> **Strict Isolation:** This repo is **100% separate** from Curse of Strahd and all Mode-2 (AI Co-Pilot / Lead DM) tabletop repos, engines, and Firebase projects. Private campaign files (`DM_SECRET_BIBLE.md`, `campaign_state.json`, `events.jsonl`) NEVER enter this public repo.

## 1. Try It Locally in 10 Seconds (Offline Demo Mode)
```powershell
cd "D:\Dungeons and Dragons Campaigns\DM_CORP_COMPANION"
python -m http.server 8080
```
Open `http://localhost:8080/asterion/?demo=1` in **two browser tabs** (one as Rael, one as Joaqs).
- Open `⚙` → **Demo Sandbox Controls** to test Split Scenes, Pre-Roll Telegraphs, Boss Break Cards, 3/4 Strain Warning glows, and all 7 skins (`cozy_sol` auto-hides Harm!).
- Tap **🎲 Roll** or any Stat pill to toggle between **🎲 Digital 2d6** and **✋ Manual / Real Dice**.

## 2. Go Live Across Devices (3 Minutes, Free Firebase Spark)
1. Create a **brand-new free Firebase Spark project** (e.g., `dm-corp-mode1` — do NOT reuse Curse of Strahd's project).
2. **Build → Realtime Database → Create Database** (locked mode). Paste `firebase/database.rules.json` into the **Rules** tab and click **Publish**.
3. **Authentication → Sign-in method**: enable **Anonymous** and **Email/Password**. Add 1 DM email/password account, copy its UID, and add `/dm_corp_admins/<DM_UID>: true` in the RTDB console.
4. **Authentication → Settings → Authorized domains**: add `<your-github-username>.github.io` and `localhost`.
5. Paste the Web App `apiKey`, `databaseURL`, and `projectId` into:
   - `asterion/world_config.js` (public companion app)
   - `ASTERION ACADEMY CAMPAIGN (ANIME ACADEMY)\state\firebase_config.local.json` (gitignored local CLI config, with `"roomSlug": "asterion_academy"` and `"enabled": true`)
6. Authenticate your DM CLI once (tokens cache outside git in `~/.dm_corp/`) and initialize the room with your easy shared table word:
   ```powershell
   python "D:\Dungeons and Dragons Campaigns\.agents\dm_corp\state_tx.py" --campaign-dir "D:\Dungeons and Dragons Campaigns\ASTERION ACADEMY CAMPAIGN (ANIME ACADEMY)" auth-login
   python "D:\Dungeons and Dragons Campaigns\.agents\dm_corp\state_tx.py" --campaign-dir "D:\Dungeons and Dragons Campaigns\ASTERION ACADEMY CAMPAIGN (ANIME ACADEMY)" init-room --room asterion_academy --table-code cobalt214
   ```
7. Push `DM_CORP_COMPANION/` to a new public GitHub repo (e.g. `dm-corp-companion`) and enable **Pages → `main` / `/root`**.
8. Send Rael & Joaqs the single clean URL! They tap their character name, enter `cobalt214` once per device, and can switch seats anytime in 1 tap.
