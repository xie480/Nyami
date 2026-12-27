import {app, net} from 'electron';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {createWriteStream} from 'node:fs';
import {mkdir, rm} from 'node:fs/promises';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';

const INSTALLER_NAME = 'NYAMI-Setup-x64.exe';
const MAX_INSTALLER_BYTES = 512 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const UPDATE_ARGS = ['/S', '--updated', '--force-run'];

/** 返回更新专用文件路径，与音频缓存和数据库隔离。 */
export function installerPath(): string {
  return path.join(app.getPath('userData'), 'updates', INSTALLER_NAME);
}

/** 下载并验证指定来源的安装包，启动 NSIS 后返回；任一步失败均抛错。 */
export async function launchUpdate(
  source: string,
  url: string,
  sha256: string,
  fetcher: typeof net.fetch,
): Promise<void> {
  const target = new URL(url);
  if (!app.isPackaged || process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('一键更新仅支持 Windows x64 安装版');
  }
  // 只执行发布清单同目录下的固定安装包，拒绝清单指定其他仓库或任意程序。
  if (target.protocol !== 'https:' || target.href !== new URL(INSTALLER_NAME, source).href) {
    throw new Error('安装包地址不支持一键更新，请手动下载');
  }

  const file = installerPath();
  await mkdir(path.dirname(file), {recursive: true});
  await rm(file, {force: true});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetcher(url, {signal: controller.signal});
    if (!response.ok || !response.body || !response.url.startsWith('https://')) {
      throw new Error(`安装包下载失败（HTTP ${response.status}）`);
    }
    const hash = createHash('sha256');
    const reader = response.body.getReader();
    /** 逐块校验响应并写入磁盘，限制实际接收字节数。 */
    async function* chunks(): AsyncGenerator<Uint8Array> {
      let size = 0;
      while (true) {
        const {done, value} = await reader.read();
        if (done) return;
        size += value.length;
        if (size > MAX_INSTALLER_BYTES) {
          throw new Error('安装包超过大小限制');
        }
        hash.update(value);
        yield value;
      }
    }
    await pipeline(chunks(), createWriteStream(file, {flags: 'wx'}));
    if (hash.digest('hex') !== sha256) {
      throw new Error('安装包 SHA-256 校验失败，请重新检查更新');
    }

    // 等到 Windows 确认进程已创建再退出，避免启动失败时关闭播放器。
    const child = spawn(file, UPDATE_ARGS, {detached: true, stdio: 'ignore'});
    await once(child, 'spawn');
    child.unref();
  } catch (error) {
    controller.abort();
    await rm(file, {force: true});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
