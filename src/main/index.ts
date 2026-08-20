/**
 * MAIN world 入口：安装网络钩子与确认桥（由 manifest 注入页面主世界）。
 */
import { installConfirmBridge, installNetworkHook } from './hook';

installNetworkHook(window as unknown as Parameters<typeof installNetworkHook>[0]);
installConfirmBridge(window as unknown as Parameters<typeof installConfirmBridge>[0]);
