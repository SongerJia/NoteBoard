// fork 取舍：当前只使用新增的「Git 同步」，把上游的「多端同步 / 备份」相关界面入口隐藏。
// 底层同步 / 备份代码、配置与 IPC 保留不动；把此开关改回 true 即可恢复全部入口。

export const SHOW_MULTI_SYNC_UI = false;