# 运行异常

## 理解现象

从用户行为与失败结果理解错误，再分析它的触发条件。错误消息、调用位置、发生前事件、版本分布各提供不同证据；同一文案未必同一原因，多条错误也可能源于一次失败。

## 建立假设

| 候选解释 | 能区分原因的问题 |
| --- | --- |
| 数据或状态不符合预期 | 代码假设与实际输入、状态在哪里分离？ |
| 依赖或环境失败 | 资源、请求或浏览器能力异常，是否传导成应用错误？ |
| 时序或生命周期变化 | 错误是否只在特定操作顺序、重复操作或页面切换中发生？ |
| 版本变化 | 是否由某个版本引入，或只发生在特定产物、配置和设备组合？ |
| 连带症状 | 这是最早失败，还是后续异常？是否阻断业务，应用能否继续或恢复？ |

优先选择与任务相关、上下文足够的记录，而非始终选择最新或数量最多的一条。

## 查询验证

错误明细或可用聚合用 errors 的 table；event 读取原始错误详情。需要验证依赖关系时，再查同访问的 requests 或 resources。

将下方 JSON 保存为 `query.json`，在项目根目录执行：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
```

详情通过 `diagnostics event event.json` / `diagnostics profile profile.json` 查询。参数从实际返回引用构造，见[查询说明](queries.md)。

按 [查询说明](queries.md) 调用 `table`，将 `statsPeriod` 换为任务范围。先看近期错误明细：

```json
{
  "dataset": "errors",
  "field": ["id", "timestamp", "visit.id", "release", "error.message", "request.id"],
  "statsPeriod": "7d",
  "sort": "-timestamp",
  "per_page": 10
}
```

若需要排列同类错误的调查优先级，可请求：

```json
{
  "dataset": "errors",
  "field": ["error.message", "count_unique(visit.id)"],
  "statsPeriod": "7d",
  "sort": "-count_unique(visit.id)",
  "per_page": 5
}
```

当前采集的错误可能缺少可用于去重的可靠身份，聚合可能返回 `AGGREGATION_UNSUPPORTED`。此时保留明细，用原始错误信息选择候选；不要用日志行数替代受影响访问数。查询结果来自捕获样本，不能作为线上错误率的分母。

1. 沿明细的 `links[id]` 读取 `event` 详情，保留错误原文、调用记录和脚本行列。
2. 对照 `release` 找到对应产物与源码；有 source map 且可访问时再映射。当前源码版本不同，应先确认同一触发路径仍存在。
3. 用真实 `visit.id` 补查相关 `requests` 或 `resources`，只有有明确依赖时才解释为错误原因。

## 使用证据分析

借鉴 Sentry 的问题调查方式，将事件分布与具体事件的调用信息、前序行为和版本结合。Shaper 不提供完整 Breadcrumbs 或回放，不能将缺失上下文补写为事实。

- 错误位置说明在哪里失败，前序事件帮助解释为什么走到这里。沿真实代码和数据流验证触发条件。
- 对照时间、版本和位置识别重复模式及新增变化。发布与错误同时出现是调查线索，不自动证明该发布导致问题。
- 将依赖失败与后续错误分开，确认最初失败是否足以解释用户行为。时间接近或相同文案不能单独建立因果。
- 用代表样本理解机制，用可靠汇总理解影响范围。捕获行数、捕获访问数和整体受影响用户数分别解释。
- 源码位置缺失、跨源错误受限或历史产物不可用时，使用可访问版本与原条件复现；无法确认的原因保持待验证。

## 形成结论与验证

说明触发条件、失败路径、用户影响及恢复情况，区分已确认原因和候选。根据业务契约决定修正逻辑、数据或失败处理，不预设加默认值、重试或吞异常。

复现原条件与相关正常路径，确认错误与业务问题均已处理。保留必要监控，再由后续同版本访问验证线上改善；本地不再报错不能代表全部场景已解决。

## 方法依据

- [Sentry 问题详情](https://docs.sentry.io/product/issues/issue-details/)：结合影响、事件分布、版本与具体记录进行调查。
- [Sentry Breadcrumbs](https://docs.sentry.io/platforms/javascript/enriching-events/breadcrumbs/)：问题前序事件作为解释上下文。
