// アプリの窓口の型(webbing は Electron の窓口を使わないので、何でも受ける形)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BuresutoApi = Record<string, (...args: any[]) => Promise<any>>;
