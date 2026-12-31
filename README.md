<div align="center">
  <img src="resource/icon.png" width="120" height="120" alt="Nyami Icon"/>

<h1 align="center">Nyami</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

### 🐾 A Modern Bilibili Audio Player for Android

基于 React Native 构建的 **Bilibili 第三方纯音频播放器**  
专注于 **高音质 · 离线同步 · 专业 DSP 调音体验**

<p>
<img src="https://img.shields.io/badge/Platform-Android-green?style=for-the-badge"/>
<img src="https://img.shields.io/badge/React%20Native-0.74-blue?style=for-the-badge"/>
<img src="https://img.shields.io/badge/TypeScript-5.x-blue?style=for-the-badge"/>
<img src="https://img.shields.io/badge/Media3-ExoPlayer-orange?style=for-the-badge"/>
<img src="https://img.shields.io/badge/License-MIT-purple?style=for-the-badge"/>
</p>

</div>

## 📥 平台版本与下载

| 平台 | Release 入口 | 说明 |
| --- | --- | --- |
| Android | [Nyami Android v2.0.3](https://github.com/xie480/Nyami/releases/tag/v2.0.3) | 当前 Android 发布版本 |
| Windows 桌面端 | [NYAMI PC v1.0.3](https://github.com/xie480/Nyami/releases/tag/desktop-v1.0.3) | Windows x64 NSIS 安装包，双击即可安装 |

> Android 端的 UI 重构工程仍在进行中，移动端界面和交互会继续迭代。

## 📱 Android v2.0.3 界面预览

<div align="center">
<table align="center" style="margin-left: auto; margin-right: auto;" cellpadding="14" cellspacing="0">
  <tr>
    <td width="50%" align="center" valign="top"><strong>首页</strong><br/><br/><img src="./resource/v2.0.3/home.jpg" width="240" alt="Android 首页界面"/></td>
    <td width="50%" align="center" valign="top"><strong>用户画像</strong><br/><br/><img src="./resource/v2.0.3/profile.jpg" width="240" alt="Android 用户画像界面"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>收藏夹列表</strong><br/><br/><img src="./resource/v2.0.3/library.jpg" width="240" alt="Android 收藏夹列表界面"/></td>
    <td width="50%" align="center" valign="top"><strong>收藏夹详情</strong><br/><br/><img src="./resource/v2.0.3/collection-detail.jpg" width="240" alt="Android 收藏夹详情界面"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>搜索</strong><br/><br/><img src="./resource/v2.0.3/search.jpg" width="240" alt="Android 搜索界面"/></td>
    <td width="50%" align="center" valign="top"><strong>歌曲推荐</strong><br/><br/><img src="./resource/v2.0.3/recommendations.jpg" width="240" alt="Android 歌曲推荐界面"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>推荐合集</strong><br/><br/><img src="./resource/v2.0.3/collections.jpg" width="240" alt="Android 推荐合集界面"/></td>
    <td width="50%" align="center" valign="top"><strong>设置</strong><br/><br/><img src="./resource/v2.0.3/settings.jpg" width="240" alt="Android 设置界面"/></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><strong>声音实验室</strong><br/><br/><img src="./resource/v2.0.3/sound-lab.jpg" width="240" alt="Android 声音实验室界面"/></td>
    <td width="50%" align="center" valign="top"><strong>播放界面</strong><br/><br/><img src="./resource/v2.0.3/player.jpg" width="240" alt="Android 播放界面"/></td>
  </tr>
</table>
</div>

## 🖥️ Windows 桌面端预览

点击底部歌曲封面或名称，进入 **极光冰湖**。播放时，极光和湖面涟漪跟随音乐变化。暂停后唱片停转，湖水和极光继续流动。

移动鼠标即可唤出控件。右上角的眼睛图标可隐藏标题和作者，四角图标可切换全屏，向下箭头可返回原页面。按 `Esc` 可逐层关闭队列、退出全屏和离开沉浸播放。

<div align="center">
<table align="center" style="margin-left: auto; margin-right: auto;">
  <tr>
    <td align="center"><strong>音乐库</strong><br/><img src="./resource/windows/library.png" width="440" alt="Windows 音乐库界面"/></td>
    <td align="center"><strong>收藏夹详情</strong><br/><img src="./resource/windows/folder-detail.png" width="440" alt="Windows 收藏夹详情界面"/></td>
  </tr>
  <tr>
    <td align="center"><strong>搜索</strong><br/><img src="./resource/windows/search.png" width="440" alt="Windows 搜索界面"/></td>
    <td align="center"><strong>桌面设置</strong><br/><img src="./resource/windows/settings.png" width="440" alt="Windows 桌面设置界面"/></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><strong>沉浸式播放</strong><br/><img src="./resource/windows/now-playing.png" width="880" alt="Windows 沉浸式播放界面"/></td>
  </tr>
</table>
</div>

---

# ✨ 项目简介

**Nyami** 是一款面向 Bilibili 用户打造的高质量纯音频播放器。

它能够解析 B 站视频音频流，并通过本地同步数据库与原生音频 DSP 引擎，为用户提供：

- 高品质在线播放
- Bilibili 站内搜索与收藏画像驱动的个性化推荐
- 自有收藏夹离线同步，以及他人收藏夹和订阅合集接入
- 收藏操作本地即时反馈，并在后台同步与重试
- 专业级 EQ 调音
- 沉浸式现代播放器 UI
- 弱网 / 离线环境无缝切换

Nyami 的目标不是简单“听视频”，而是打造 **真正可替代主流音乐 App 的 Bilibili 音乐生态体验**。

## 📦 当前版本

当前 Android 版本：**Nyami v2.0.3**（2026-10-19）。本次版本恢复收藏夹关键词 / 作者搜索，修复完整搜索结果的播放队列，并统一主题、内容浏览、播放、设置与音效界面的交互体验。

[查看 v2.0.3 完整更新日志](release/RELEASE_NOTES_v2.0.3.md)

---

# 🚀 核心特性

## 🎧 专业级音频引擎

基于 **Media3 / ExoPlayer** 深度定制音频处理链：

- 10 段 Graphic EQ
- 8 段 Parametric EQ（PEQ）
- Biquad / RBJ 滤波器
- 实时 FFT 分析
- OpenGL 频谱渲染
- 猫耳动态频谱动画
- 后台播放 / 锁屏控制 / 通知栏媒体中心集成

---

## 📦 离线收藏夹同步

基于 **WatermelonDB** 构建高性能本地增量同步架构：

- 收藏夹全量同步
- 增量更新检测
- 他人收藏夹和已订阅合集同步，可选择显示并浏览、播放
- 收藏与取消收藏即时反馈，后台同步失败后重试
- 本地索引、收藏目录和标签数据持久化
- 弱网自动降级
- 离线缓存播放
- 断点恢复同步

即使离线，也能像本地音乐播放器一样使用。

---

## 🔐 深度 Bilibili API 集成

内置：

- Bilibili 二维码登录与登录态刷新
- WBI 签名算法
- Cookie 状态管理
- 收藏夹权限解析
- 站内视频搜索与收藏操作
- 高音质音频流获取
- API 限流令牌桶保护

保障账号安全与稳定访问。

---

## 🔎 发现与个性化推荐

- 根据本地收藏视频的标签生成兴趣画像，提供歌曲推荐，并从已收藏的他人收藏夹和订阅合集中推荐歌单。
- 发现页展示画像与推荐依据；首页推荐支持手动刷新、分页加载和近期内容去重。
- 首页推荐按 5 小时周期更新，并过滤过去 7 天内的重复内容；推荐歌单可订阅并加入本机同步目录。
- Bilibili 在线搜索支持滚动加载，搜索结果可按展示顺序加入播放队列或收藏到 B 站。

---

## 🎨 现代化 UI 体验

Nyami 提供完整沉浸式设计语言：

- Glassmorphism 毛玻璃主题
- 深色模式
- 流畅手势交互
- 全局底部导航与迷你播放器
- 唱片视觉、随音频律动的频谱环和封面主题色背景
- 可调节的播放页背景模糊度
- 定时暂停与直达对应 Bilibili 视频详情
- 优化后的 EQ 实验室与播放进度控制
- Android 原生媒体面板联动
- 锁屏播放器控制

---

# 🛠 技术栈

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

# 📂 项目架构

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
│   ├── unit/       # Jest 单元测试
│   ├── manual/     # 手动诊断工具
│   └── ios/        # XCTest 源码与配置
│
└── resource/
```

---

# ⚡ 快速开始

## 环境要求

- Node.js ≥ 18
- JDK 17
- Android Studio
- Android SDK 34+
- Yarn / npm

---

## 安装

```bash
git clone <repository-url>
cd Nyami
npm install
```

或

```bash
yarn install
```

---

## 启动 Metro

```bash
npm start
```

---

## 启动 Android

```bash
npm run android
```

---

## 测试

```bash
npm test
```

Jest 自动测试位于 `tests/unit/`。`tests/manual/` 下的 API 与依赖诊断工具需要单独运行，不属于默认 Jest 测试集。

---

# 🔑 登录 Bilibili

为了访问：

- 私密收藏夹
- 更高音质流
- 用户订阅内容

请在应用内：

`设置 → 账号登录`

支持 Bilibili 二维码登录。登录后 Nyami 会处理登录态刷新，并自动完成：

- WBI 鉴权
- Cookie 刷新
- 请求签名

---

# ⚠️ 注意事项

- 首次使用请前往设置页面同步全局索引
- 当前仅支持 **Android**
- 推荐 Android 12+
- 测试设备：

```text
iQOO 11S · Android 15
```

- 内置限流保护机制，避免高频请求触发风控

---

# 📜 License

MIT License

---

<div align="center">

**Nyami · 吾辈只是一只猫罢了 🐾**

</div>
