jest.mock('electron', () => ({
  app: {isPackaged: true, getPath: jest.fn(), quit: jest.fn()},
}));
jest.mock('node:child_process', () => ({spawn: jest.fn()}));

import {app} from 'electron';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {installerPath} from '../../desktop/main/updater/installer';
import {UpdateService} from '../../desktop/main/updater/updateService';

const payload = Buffer.from('test installer');
const manifest = {
  version: '1.1.0',
  url: 'NYAMI-Setup-x64.exe',
  sha256: createHash('sha256').update(payload).digest('hex'),
};
const source = 'https://example.org/latest.json';

/** 以隔离的更新清单和模拟响应构造测试服务，返回服务与请求记录。 */
function fixture(fields = {}) {
  const fetcher = jest.fn()
    .mockResolvedValueOnce({
      ok: true,
      headers: {get: () => null},
      text: async () => JSON.stringify({...manifest, ...fields}),
    })
    .mockResolvedValueOnce({
      ok: true,
      url: new URL(manifest.url, source).href,
      body: new Response(payload).body,
    });
  const service = new UpdateService({info: jest.fn(), warn: jest.fn()} as never, {
    source, currentVersion: '1.0.0', fetcher,
  });
  return {service, fetcher};
}

const describeWindows = process.platform === 'win32' && process.arch === 'x64'
  ? describe
  : describe.skip;

describeWindows('Windows 一键升级', () => {
  let root: string;
  beforeEach(async () => {
    jest.clearAllMocks();
    root = await mkdtemp(path.join(process.cwd(), 'update-test-'));
    jest.mocked(app.getPath).mockReturnValue(root);
  });
  afterEach(async () => {
    await rm(root, {recursive: true});
  });

  it('仅启动一次已校验安装包，并保留原有数据', async () => {
    const files = ['db/library', 'cache/audio/song', 'cache/images/cover', 'settings/config'];
    for (const file of files) {
      await mkdir(path.dirname(path.join(root, file)), {recursive: true});
      await writeFile(path.join(root, file), file);
    }
    const child = Object.assign(new EventEmitter(), {unref: jest.fn()});
    jest.mocked(spawn).mockImplementationOnce(() => {
      process.nextTick(() => child.emit('spawn'));
      return child as never;
    });
    const {service, fetcher} = fixture();
    await service.install();
    expect(fetcher).not.toHaveBeenCalled();
    await service.check();
    await Promise.all([service.install(), service.install(), service.check()]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn).toHaveBeenCalledWith(installerPath(), ['/S', '--updated', '--force-run'],
      {detached: true, stdio: 'ignore'});
    expect(await readFile(installerPath())).toEqual(payload);
    expect(app.quit).toHaveBeenCalledTimes(1);
    for (const file of files) {
      expect(await readFile(path.join(root, file), 'utf8')).toBe(file);
    }
  });

  it.each([
    [{sha256: '0'.repeat(64)}, 'SHA-256'],
    [{url: 'https://other.example/NYAMI-Setup-x64.exe'}, '地址'],
  ])('拒绝不可信安装包 %j', async (fields, message) => {
    const {service} = fixture(fields);
    await service.check();
    expect((await service.install()).error).toContain(message);
    expect(spawn).not.toHaveBeenCalled();
    expect(app.quit).not.toHaveBeenCalled();
    await expect(readFile(installerPath())).rejects.toMatchObject({code: 'ENOENT'});
  });

  it('启动失败时保持运行并允许重试', async () => {
    jest.mocked(spawn).mockImplementationOnce(() => {
      const child = new EventEmitter();
      process.nextTick(() => child.emit('error', new Error('blocked')));
      return child as never;
    });
    const {service} = fixture();
    await service.check();
    expect(await service.install()).toMatchObject({status: 'available', error: 'blocked'});
    expect(app.quit).not.toHaveBeenCalled();
  });
});
