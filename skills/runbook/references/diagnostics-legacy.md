# 旧项目诊断查询

使用本项目身份与平台权限，保留应用绑定和云资源。

在项目根目录使用 CLI：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics datasets
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
```

其他目录执行时加 --workspace <旧项目根目录>；CLI 读取原项目服务地址、绑定和授权。支持 datasets、fields、table、timeseries、event、profile，各操作参数保存为 JSON 文件。包内 Node 脚本保留兼容用途。

query.json 示例：

```json
{"dataset":"resources","field":["resource.url","duration"],"statsPeriod":"24h","sort":"-duration","per_page":5}
```

搜索支持 field:value、数值比较、AND/OR/NOT、括号、has:field。排序字段必须已选择；负号表示降序。
start/end 与 statsPeriod 二选一；翻页保留原参数及 nextCursor。详情沿用结果返回的 dataset/id/routing_hint/start/end。
超出预算时缩小范围，并说明新的范围；缺测、无权限或请求失败均保留未知，不用零替代，不从抽样现场反推总体比例。

授权失败时运行 `shaper-legacy auth login` 获取原应用恢复说明。新下载包只作为授权恢复来源，通过 `auth login --from <解压目录>` 自动读取和校验；不用复制 Token，也不用把代码或资源搬到新包。
恢复凭据只影响本维护工具和本诊断客户端；原有其他脚本继续使用原凭据。此命令不承诺恢复所有历史脚本的授权。

更新由官方指定版本的 `shaper-legacy skills update` 完成，整组管理技能、参考和诊断客户端。冲突时停止；中断后使用 `skills restore`。不要自行覆盖整个 runbook，不要删除旧项目标识绕过兼容检查。
更新完成前不并行运行该组件；客户端需要重新加载或新对话才能发现新技能时，先完成该步骤。开发、验证和发布沿用原 runbook。
