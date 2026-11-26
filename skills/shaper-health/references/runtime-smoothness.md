# 画面卡顿

## 理解现象

先判断是持续不流畅、偶发停顿、运行越久越慢，还是暂停恢复附近的长间隔。页面的执行、渲染、设备负担与浏览器调度都可能影响画面，不能把 rAF 间隔直接当作函数执行时长。

## 建立假设

| 候选解释 | 能区分原因的问题 |
| --- | --- |
| 执行工作占用 | 哪些活动与停顿重叠？工作是持续过多还是集中发生？ |
| 渲染负担 | 画面更新是否受布局、绘制、合成或图形处理限制？ |
| 内存压力 | 是否随运行时长或操作次数变差，伴随分配、回收或持续增长？ |
| 场景与资源变化 | 停顿是否集中于切换场景、准备资源或数据变化？ |
| 暂停与恢复 | 极长间隔是否来自后台、锁屏或调试暂停，而非持续游玩？ |
| 设备与测量条件 | 是否只在某些设备、刷新率、版本或采集条件下出现？ |

这些是候选机制，不是固定引擎调用链。先找与现象匹配的方向，再决定需要哪些记录。

## 查询验证

帧间隔和执行工作都用 executions 的 table，按 execution.type 区分；event 读取该条详情，profile 读取可用采样。

将下方 JSON 保存为 `query.json`，在项目根目录执行：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
```

详情通过 `diagnostics event event.json` / `diagnostics profile profile.json` 查询。参数从实际返回引用构造，见[查询说明](queries.md)。

按 [查询说明](queries.md) 调用 `table`，将 `statsPeriod` 换为任务范围。先看较长的帧间隔：

```json
{
  "dataset": "executions",
  "field": ["id", "timestamp", "visit.id", "release", "execution.type", "start_offset", "duration", "profile.id"],
  "query": "execution.type:frame_interval",
  "statsPeriod": "7d",
  "sort": "-duration",
  "per_page": 10
}
```

取得候选访问后查同次访问的执行工作，替换下面编号：

```json
{
  "dataset": "executions",
  "field": ["id", "execution.type", "start_offset", "duration", "execution.blocking_duration", "profile.id"],
  "query": "visit.id:替换为真实编号 AND (execution.type:long_task OR execution.type:long_frame)",
  "statsPeriod": "7d",
  "sort": "-duration",
  "per_page": 10
}
```

沿返回引用取 `event` 详情；存在采样编号时再读 `profile`。对照实际起止判断是否与异常帧重叠。若采样缺失，可从其他访问寻找相同代码热点作为候选，再在原场景复现验证。

## 使用证据分析

- 在停顿时间窗内观察执行与渲染活动，区分直接耗时、子调用耗时和重复出现的活动。浏览器性能轨迹可从调用树、耗时汇总和事件顺序提供不同视角；Shaper 抽样调用记录不能提供同等精度的耗时。
- 没有明显 JavaScript 热点时，继续考虑渲染与设备限制。脚本不是唯一的画面瓶颈。
- 越玩越慢时，检查内存和工作量随时间变化。频繁回收、占用过高和持续泄漏是不同候选，需要相应观测；一次分配峰值不足以确认泄漏。
- rAF 通常在后台暂停。恢复附近的极长间隔要结合页面状态和采集口径解释，不能直接认定用户持续卡住同样时长。
- 对比多个同场景样本，区分普遍模式与极端记录；其他访问的相似热点可用于选方向，不能替代当前片段的关联证据。

先查 measurements 的 rAF 观测，再关联 executions、profiles。按 visit.id、document.id 查询 events 的 visibility/lifecycle，检查前后台边界；views 是捕获时快照，不能代替整个区间的可见性记录。目前没有内存或 GPU 数据，需浏览器测量补证。

## 形成结论与验证

说明在哪个场景、何种条件下更新画面受阻，以及证据最支持哪一类机制。按确定的瓶颈选择修改，保留玩法和视觉要求，不默认缓存、对象池或降画质。

比较同设备、画质、场景和观察时长下的停顿分布。持续游玩、场景切换和恢复分别验证；同时观察交互及资源使用，防止局部改善带来其他退化。

## 方法依据

- [Chrome 性能轨迹分析](https://developer.chrome.com/docs/devtools/performance/reference)：按调用、直接耗时和事件顺序定位工作。
- [Chrome 内存问题](https://developer.chrome.com/docs/devtools/memory-problems)：区分内存占用、泄漏与回收影响。
- [MDN requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)：后台暂停和刷新调度语义。
