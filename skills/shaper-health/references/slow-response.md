# 响应慢

## 理解现象

先找具体慢操作及用户期待的变化。INP 观察操作到下一次绘制的延迟，不等于整个业务完成时间。平台汇总用于确定问题范围，不能从一个分数推断所有操作都慢。

## 建立假设

| 阶段或条件 | 能区分原因的问题 |
| --- | --- |
| 输入等待 | 用户操作发生时，什么工作阻止浏览器开始处理？ |
| 事件处理 | 哪些回调与同步工作由操作触发，耗时在哪里？ |
| 画面更新 | 处理后为何还未绘制？是否有渲染或其他同帧工作？ |
| 业务等待 | 首次反馈是否及时，真正慢的是后续结果吗？ |
| 触发条件 | 发生在加载期间、稳定运行、特定操作或特定数据量下吗？ |

Google 建议从真实交互线索进入本地复现。缺少交互信息时，可沿常用流程和加载期间操作寻找候选，但应明确它是本地发现，不冒充线上原操作。

## 查询验证

执行热点用 executions 的 table；用 event 读脚本信息，profile 读采样。只有业务依赖相关时才查 requests；这些记录不是 INP 交互阶段列表。

将下方 JSON 保存为 `query.json`，在项目根目录执行：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
```

详情通过 `diagnostics event event.json` / `diagnostics profile profile.json` 查询。参数从实际返回引用构造，见[查询说明](queries.md)。

按 [查询说明](queries.md) 调用 `table`，用任务的实际时间范围替换 `statsPeriod`。怀疑主线程执行影响反馈时，可查长任务和长动画帧：

```json
{
  "dataset": "executions",
  "field": ["id", "visit.id", "release", "execution.type", "start_offset", "duration", "execution.blocking_duration", "profile.id"],
  "query": "execution.type:long_task OR execution.type:long_frame",
  "statsPeriod": "7d",
  "sort": "-duration",
  "per_page": 10
}
```

1. 沿候选记录的返回引用调用 `event`，读取已采集的脚本位置、执行时段和阻塞信息。
2. 有 `profile.id` 时，通过 [查询说明](queries.md) 的采样查询读取详情；优先查看异常时段命中的调用路径。
3. 已知慢交互所在访问时，加上该 `visit.id` 及实际时间范围查询。没有时，以上只是代码热点候选，不代表已经找到慢交互。

先查 measurements，条件 measurement.name:INP，选择 inp.input_delay、inp.processing_duration、inp.presentation_delay；读取详情 attribution 中可用的 target、interactionTime、nextPaintTime，再按 visit.id、document.id 查询重叠执行记录。不能把长任务直接称为 INP；目标或阶段缺失时需复现。只有请求处于操作等待链上才补查 requests。

## 使用证据分析

先把目标操作与时间线对应，再定位输入等待、处理、绘制中主要的延迟。三部分都可能贡献问题，也可能同时受多项工作影响。

- 交互前的长任务可能阻止处理；事件处理器本身可以很快。优化方向由实际延迟阶段决定。
- 一次交互可能包含多个事件回调。已有阶段记录按其统计范围解释，不能把重叠回调随意累加。
- 处理结束不意味着画面已经更新。需要结合布局、绘制及提交前后的工作判断。
- 网络慢与响应慢不是同义词。核实请求是否延迟首次反馈，或只是延迟业务完成。
- 调用位置和采样提供代码线索，不直接证明该函数造成当前操作延迟。使用同次时序、代码入口或复现确认。

## 形成结论与验证

结论应包含具体操作、主要延迟阶段和相关工作。若只发现长任务，保持为热点候选，继续寻找能建立或否定关联的证据。

根据必要工作和业务约束选择修复。复测原操作的反馈时间与最终结果，并按改动覆盖相关交互路径。更换调度方式、缩短某个函数或提前显示反馈，均需确认实际体验收益。

## 方法依据

- [Google INP 优化](https://web.dev/articles/optimize-inp)：真实交互定位及输入等待、处理、显示三阶段分析。
- [Google 本地交互诊断](https://web.dev/articles/manually-diagnose-slow-interactions-in-the-lab)：通过实际操作与性能轨迹验证慢交互。
