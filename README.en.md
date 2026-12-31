<div align="center">
  <img src="resource/icon.png" width="120" height="120" alt="Nyami Icon"/>

<h1 align="center">Nyami</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

### 🐾 A Modern Bilibili Audio Player for Android

A **third-party, audio-only Bilibili player** built with React Native  
Focused on **high-fidelity sound · offline synchronization · professional DSP tuning**

<p>
<img src="https://img.shields.io/badge/Platform-Android-green?style=for-the-badge"/>
<img src="https://img.shields.io/badge/React%20Native-0.74-blue?style=for-the-badge"/>
<img src="https://img.shields.io/badge/TypeScript-5.x-blue?style=for-the-badge"/>
<img src="https://img.shields.io/badge/Media3-ExoPlayer-orange?style=for-the-badge"/>
<img src="https://img.shields.io/badge/License-MIT-purple?style=for-the-badge"/>
</p>

</div>

## 📥 Platform Releases and Downloads

| Platform | Release | Details |
| --- | --- | --- |
| Android | [Nyami Android v2.0.3](https://github.com/xie480/Nyami/releases/tag/v2.0.3) | Current Android release |
| Windows desktop | [NYAMI PC v1.0.3](https://github.com/xie480/Nyami/releases/tag/desktop-v1.0.3) | Windows x64 NSIS installer; double-click to install |

> Android UI refactoring is still in progress; mobile interfaces and interactions will continue to evolve.

## 📱 Android v2.0.3 Screenshots

<div align="center">
<table align="center" style="margin-left: auto; margin-right: auto;" cellpadding="14" cellspacing="0">
  <tr>
    <td width="50%" align="center" valign="top"><strong>Home</strong><br/><br/><img src="./resource/v2.0.3/home.jpg" width="240" alt="Android Home"/></td>
    <td width="50%" align="center" valign="top"><strong>User Profile</strong><br/><br/><img src="./resource/v2.0.3/profile.jpg" width="240" alt="Android User Profile"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>Favorites List</strong><br/><br/><img src="./resource/v2.0.3/library.jpg" width="240" alt="Android Favorites List"/></td>
    <td width="50%" align="center" valign="top"><strong>Favorites Details</strong><br/><br/><img src="./resource/v2.0.3/collection-detail.jpg" width="240" alt="Android Favorites Details"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>Search</strong><br/><br/><img src="./resource/v2.0.3/search.jpg" width="240" alt="Android Search"/></td>
    <td width="50%" align="center" valign="top"><strong>Song Recommendations</strong><br/><br/><img src="./resource/v2.0.3/recommendations.jpg" width="240" alt="Android Song Recommendations"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>Recommended Collections</strong><br/><br/><img src="./resource/v2.0.3/collections.jpg" width="240" alt="Android Recommended Collections"/></td>
    <td width="50%" align="center" valign="top"><strong>Settings</strong><br/><br/><img src="./resource/v2.0.3/settings.jpg" width="240" alt="Android Settings"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>Sound Lab</strong><br/><br/><img src="./resource/v2.0.3/sound-lab.jpg" width="240" alt="Android Sound Lab"/></td>
    <td width="50%" align="center" valign="top"><strong>Player</strong><br/><br/><img src="./resource/v2.0.3/player.jpg" width="240" alt="Android Player"/></td>
  </tr>
</table>
</div>

## 🖥️ Windows Desktop Preview

Click the song cover or title at the bottom to enter **Aurora Ice Lake**. During playback, the aurora and lake ripples respond to the music. When paused, the record stops spinning while the water and aurora continue to flow.

Move the mouse to reveal the controls. The eye icon in the upper-right hides the title and artist, the four-corner icon toggles fullscreen, and the downward arrow returns to the previous page. Press `Esc` to dismiss the queue, exit fullscreen, and leave immersive playback in sequence.

<div align="center">
<table align="center" style="margin-left: auto; margin-right: auto;">
  <tr>
    <td align="center"><strong>Music Library</strong><br/><img src="./resource/windows/library.png" width="440" alt="Windows Music Library"/></td>
    <td align="center"><strong>Favorites Details</strong><br/><img src="./resource/windows/folder-detail.png" width="440" alt="Windows Favorites Details"/></td>
  </tr>
  <tr>
    <td align="center"><strong>Search</strong><br/><img src="./resource/windows/search.png" width="440" alt="Windows Search"/></td>
    <td align="center"><strong>Desktop Settings</strong><br/><img src="./resource/windows/settings.png" width="440" alt="Windows Desktop Settings"/></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><strong>Immersive Playback</strong><br/><img src="./resource/windows/now-playing.png" width="880" alt="Windows Immersive Playback"/></td>
  </tr>
</table>
</div>

---

# ✨ About

**Nyami** is a high-quality audio-only player for Bilibili users.

It resolves Bilibili video audio streams and combines a local synchronization database with a native audio DSP engine to provide:

- High-quality online playback
- Bilibili search and personalized recommendations driven by favorites profiles
- Offline synchronization of your own favorites, and integration of other users' favorites and subscribed collections
- Immediate local feedback for favorites actions, with background synchronization and retries
- Professional-grade EQ tuning
- Immersive modern player UI
- Seamless switching between weak-network and offline environments

Nyami's goal is not simply to listen to videos, but to create **a Bilibili music experience that can genuinely replace mainstream music apps**.

## 📦 Current Version

Current Android version: **Nyami v2.0.3** (2026-10-19). This release restores keyword/creator searches in favorites, fixes the playback queue for complete search results, and unifies interactions across theme, content browsing, playback, settings, and audio effects screens.

[View the full v2.0.3 changelog](release/RELEASE_NOTES_v2.0.3.md)

---

# 🚀 Core Features

## 🎧 Professional Audio Engine

A deeply customized audio processing pipeline based on **Media3 / ExoPlayer**:

- 10-band Graphic EQ
- 8-band Parametric EQ (PEQ)
- Biquad / RBJ filters
- Real-time FFT analysis
- OpenGL spectrum rendering
- Animated cat-ear spectrum visuals
- Background playback / lock screen controls / notification media center integration

---

## 📦 Offline Favorites Synchronization

A high-performance local incremental synchronization architecture based on **WatermelonDB**:

- Full favorites synchronization
- Incremental update detection
- Synchronize other users' favorites and subscribed collections, with selectable display, browsing, and playback
- Immediate feedback for adding/removing favorites; retries on background synchronization failure
- Persistent local indexes, favorites directories, and tag data
- Automatic degradation on weak networks
- Offline cached playback
- Resumable synchronization

It works like a local music player even when offline.

---

## 🔐 Deep Bilibili API Integration

Includes:

- Bilibili QR-code login and session refresh
- WBI signing algorithm
- Cookie state management
- Favorites permissions handling
- On-platform video searches and favorites actions
- High-quality audio stream retrieval
- Token-bucket API rate limiting

Designed to protect account security and stable access.

---

## 🔎 Discovery and Personalized Recommendations

- Builds an interest profile from tags on locally favorited videos, recommends songs, and suggests playlists from saved favorites of other users and subscribed collections.
- The discovery page explains the profile and recommendation rationale; home recommendations support manual refresh, pagination, and recent-content deduplication.
- Home recommendations update on a five-hour cycle and exclude duplicates from the past seven days; recommended playlists can be subscribed to and added to the local synchronization directory.
- Bilibili online search supports incremental scrolling; results can be queued for playback in display order or favorited on Bilibili.

---

## 🎨 Modern UI Experience

Nyami offers a complete immersive design language:

- Glassmorphism theme
- Dark mode
- Smooth gesture interactions
- Global bottom navigation and mini-player
- Record visuals, audio-reactive spectrum ring, and cover-themed backgrounds
- Adjustable player background blur
- Sleep timer and direct links to corresponding Bilibili video pages
- Refined EQ lab and playback progress controls
- Android native media panel integration
- Lock screen player controls

---

# 🛠 Tech Stack

## Frontend

- **React Native 0.74**
- **TypeScript**
- **React Navigation 7**
- **Zustand**
- **WatermelonDB**
- **MMKV**
- **React Native Track Player**

---

## Android Native

- **Kotlin**
- **Media3 / ExoPlayer**
- **OpenGL ES**
- **JNI / C++ DSP**
- **Custom AudioProcessor Pipeline**

---

# 📂 Project Structure

```text
Nyami
├── src/
│   ├── screens/
│   ├── components/
│   ├── store/
│   ├── database/
│   ├── api/
│   └── player/
│
├── android/
│   ├── native-dsp/
│   ├── audio-engine/
│   └── spectrum-renderer/
│
├── tests/
│   ├── unit/       # Jest unit tests
│   ├── manual/     # Manual diagnostic tools
│   └── ios/        # XCTest source and configuration
│
└── resource/
```

---

# ⚡ Quick Start

## Requirements

- Node.js ≥ 18
- JDK 17
- Android Studio
- Android SDK 34+
- Yarn / npm

---

## Installation

```bash
git clone <repository-url>
cd Nyami
npm install
```

or

```bash
yarn install
```

---

## Start Metro

```bash
npm start
```

---

## Launch Android

```bash
npm run android
```

---

## Testing

```bash
npm test
```

Jest automated tests live in `tests/unit/`. API and dependency diagnostic tools in `tests/manual/` must be run separately and are not included in the default Jest suite.

---

# 🔑 Bilibili Login

To access:

- Private favorites
- Higher-quality audio streams
- User subscriptions

In the app, go to:

`Settings → Account Login`

Bilibili QR-code login is supported. After login, Nyami handles session refresh and automatically performs:

- WBI authentication
- Cookie refresh
- Request signing

---

# ⚠️ Notes

- On first use, go to Settings to synchronize the global index.
- Currently only **Android** is supported in the mobile app described here; the separate Windows desktop release is listed above.
- Android 12+ recommended.
- Test device:

```text
iQOO 11S · Android 15
```

- Built-in rate limiting helps prevent frequent requests from triggering risk controls.

---

# 📜 License

MIT License

---

<div align="center">

**Nyami · I am but a cat 🐾**

</div>
