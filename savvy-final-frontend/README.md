# Savvy Frontend

This app uses **Expo SDK 58**. Use an Expo Go version compatible with SDK 58; on Android, the [official Expo SDK 58 download page](https://expo.dev/go?sdkVersion=58&platform=android&device=true) provides the matching app if the Play Store version is incompatible.

## Install
```bash
npm install
```

## Start
```bash
npm start
```

---

## Open on Android Emulator (press `a`)

The emulator must already be running before you press `a`. Here's how:

1. Open **Android Studio**
2. Click **More Actions → Virtual Device Manager** (or Tools → AVD Manager)
3. Click the **▶ Play** button next to any device (e.g. Pixel 6, API 34)
4. Wait for the emulator to fully boot (see Android home screen)
5. Go back to the terminal running `npm start` and press **`a`**

**Android emulator API URL:**
In `.env`, use:
```
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000
```
(Android emulator uses `10.0.2.2` to reach your computer's localhost)

---

## Open on iOS Simulator (press `i`)
Requires Mac + Xcode installed. Press `i` in the terminal.
`.env` URL stays as `http://localhost:3000`.

---

## Open on physical phone (scan QR)
1. Install **Expo Go for SDK 58** (use the matching Android build linked above if needed)
2. Make sure phone is on the **same WiFi** as your computer
3. In `.env`, set your computer's local IP:
   ```
   EXPO_PUBLIC_API_URL=http://192.168.x.x:3000
   ```
   Find IP: Mac → System Settings → Wi-Fi → Details | Windows → `ipconfig`
4. Scan the QR code shown in terminal with Expo Go

---

## .env quick reference
| Device | EXPO_PUBLIC_API_URL |
|--------|-------------------|
| iOS Simulator | `http://localhost:3000` |
| Android Emulator | `http://10.0.2.2:3000` |
| Physical phone | `http://YOUR_LAN_IP:3000` |
