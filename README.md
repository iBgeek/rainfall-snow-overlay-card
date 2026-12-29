# Rainfall / Snow Overlay

An invisible, dashboard-wide rain and snow effect for Home Assistant. Whenever your weather station or weather entity reports rain or snow, animated raindrops (with water splashes along the bottom of your dashboard) or drifting snowflakes appear over your pages — tilted by live wind speed and scaled to actual precipitation intensity.

You **never have to add a card to any dashboard page**. Once installed as a dashboard resource, a floating **Rain / Snow Overlay** settings button appears in the bottom-right corner whenever you open **Edit Dashboard**, and disappears completely during normal viewing.

## Screenshots

All screenshots use demo data.

### Live rain overlay with wind tilt and bottom splashes

![Rainfall overlay over a dark-glass weather dashboard](docs/images/view-rain-overlay.png)

### Live snow overlay

![Snow overlay over a dark-glass weather dashboard](docs/images/view-snow-overlay.png)

### Edit-mode Settings & Live Preview modal

![Rain / Snow Overlay settings and live preview modal](docs/images/view-settings-modal.png)

## Features

- **Zero card placement required:** Runs automatically across all dashboards (or only the dashboard URLs you pick)
- **Sensor-driven intensity:** Scales automatically across Light, Medium, Heavy, and Severe tiers from your rain-rate sensor or weather entity
- **Realistic physics:** Wind-tilted rain streaks with animated water splashes at the bottom edge of the viewport, plus drifting snowflakes
- **Auto Rain / Snow detection:** Automatically switches between rain and snow using your precipitation-type sensor, outdoor temperature sensor, or weather entity — or lock to Rain Only / Snow Only
- **Edit-mode floating Settings modal:** Appears only when you click **Edit Dashboard** (pencil icon), with **Auto-Detect Sensors**, four per-tier intensity sliders, and instant **Live Preview** buttons (Live, Light, Medium, Heavy, Severe, Snow, Off)
- **Click-through canvas:** Uses `pointer-events: none` so every button and card on your dashboard stays 100% interactive

## Installation (Beginner-Friendly Guide)

### Marketplace

Once **Rainfall / Snow Overlay** is available in the Marketplace, you can install it by searching for it:

1. In Home Assistant, open **Settings > Marketplace** (HACS).
2. Search for **Rainfall / Snow Overlay**.
3. Open it and click **Download**.
4. Reload your browser — you are ready to turn it on! (No need to add a card to any page.)

Until then, use the custom repository steps below.

### Manual: add as a custom repository

1. In Home Assistant, open **HACS** (or **Settings > Marketplace**).
2. Click the **three-dot menu (⋮)** in the top-right corner and choose **Custom repositories**.
3. Paste `https://github.com/iBgeek/rainfall-snow-overlay-card`, set Category to **Dashboard**, and click **Add**.
4. Find **Rainfall / Snow Overlay** and click **Download**.
5. Refresh your browser — you are ready to turn it on! (No need to add a card to any page.)

### Option B — Manual Install

1. Copy `rainfall-snow-overlay-card.js` into your Home Assistant folder:
   `/config/www/rainfall-snow-overlay-card/rainfall-snow-overlay-card.js`
2. In Home Assistant, go to **Settings > Dashboards**.
3. Click the **three-dot menu (⋮)** in the top-right corner and select **Resources**.
4. Click **Add Resource**, enter:
   - **URL:** `/local/rainfall-snow-overlay-card/rainfall-snow-overlay-card.js`
   - **Resource type:** **JavaScript Module**
5. Click **Create**, then refresh your browser.

## How to Turn It On & Adjust Settings

1. Open any Home Assistant dashboard and click **Edit Dashboard** (the pencil icon in the top-right corner).
2. Click the floating **Rain / Snow Overlay** button that appears in the **bottom-right corner**.
3. Check **Enable Dashboard-Wide Overlay**.
4. Choose **All Dashboards** (or choose **Selected Dashboards** and enter URL prefixes such as `/lovelace, /dashboard-home`).
5. Click **Auto-Detect Sensors** (or manually pick your precipitation rate, precipitation type, wind speed, wind direction, outdoor temperature, and/or weather entity from the dropdowns).
6. Use the **Live Full-Screen Preview** buttons (`Light`, `Medium`, `Heavy`, `Severe`, `Snow`) to test the look and adjust the four intensity sliders if desired.
7. Click **Save Settings** and exit **Edit Dashboard** — the floating button disappears completely, and the overlay will activate automatically whenever it rains or snows.

> **Good to know:** Overlay settings are saved in your browser (`localStorage`) per device, so if you view Home Assistant on a PC, wall tablet, and phone, you can configure each screen once to match its size and taste.

## Optional Companion Card

If you prefer a visible control panel directly on a test or utility page, you can also add `custom:rainfall-snow-overlay-card` from the card picker. Most users will not need this because the Edit-mode floating button controls everything without taking up dashboard space.

## License

MIT. See [LICENSE](LICENSE).
