# 白屏

## 理解现象

白屏描述用户没有看到预期内容，并不指定原因。先核对发生在首次打开、页面切换还是运行途中，是否自行恢复，以及当时实际可见的画面。加载过慢、流程失败、显示异常和检测偏差可以产生相似报告。

## 建立假设

| 候选解释 | 能区分原因的问题 |
| --- | --- |
| 内容尚未准备好 | 正在等待什么必要条件？它最终完成了吗，完成后内容是否出现？ |
| 显示流程被中断 | 哪一步没有继续？失败来自应用、外部依赖、环境能力还是状态流转？ |
| 内容存在但没有呈现 | 应用是否运行、节点或画布是否存在？实际可见性与预期是否一致？ |
| 原有内容消失 | 消失前的操作、路由或生命周期变化是什么？ |
| 监控与实际体验不一致 | 采样方式能否识别该应用的内容，采集时的页面状态是否有效？ |

选择能解释当前现象的候选，不要求按表逐项排查。达到检测时间时仍为空白，可能触发报告；检测阈值不是应用超时，也不会使应用变白。最终恢复仍可能意味着用户经历了过长的空白。

## 查询验证

资源等待用 resources，运行异常用 errors，请求失败用 requests；都通过 table 查询，详情用 event。先按当前假设选择数据集。

将下方 JSON 保存为 `query.json`，在项目根目录执行：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
```

详情通过 `diagnostics event event.json` / `diagnostics profile profile.json` 查询。参数从实际返回引用构造，见[查询说明](queries.md)。

按 [查询说明](queries.md) 调用查询能力。以下均为 `table` 参数；先用任务给出的绝对时间范围替换示例的 `statsPeriod`，应用由当前项目绑定。

怀疑流程失败时，可查询错误。没有明确线索时，以下近期记录可作为发现候选的入口，不代表它们与白屏相关：

```json
{
  "dataset": "errors",
  "field": ["id", "timestamp", "visit.id", "release", "start_offset", "error.message"],
  "statsPeriod": "7d",
  "sort": "-timestamp",
  "per_page": 10
}
```

怀疑内容在等待资源时，可查明显慢的资源；1 秒只用于缩小候选，不代表根因或健康分阈值：

```json
{
  "dataset": "resources",
  "field": ["id", "visit.id", "resource.path", "start_offset", "duration", "resource.size"],
  "query": "duration:>1000",
  "statsPeriod": "7d",
  "sort": "-duration",
  "per_page": 10
}
```

候选确定后：

1. 用返回的 `links[id]` 读 `event` 详情，保留错误原文、脚本位置或资源状态。
2. 在相同时间范围内，用真实 `visit.id` 查询 `resources`、`errors`、`requests`。例如 `query: "visit.id:真实编号"`。查询请求可选 `http.url`、`http.status_code`、`duration`，通过 `http.status_code:>=400` 找明确 HTTP 失败。
3. 通过 resource.outcome、http.status_code 筛选失败候选；未知字段仍需读详情或浏览器网络记录。网络失败也可能没有 HTTP 状态，不能只查 4xx/5xx。

先查 measurements，条件 measurement.name:blank；读取详情中的检测信息。再按实际 visit.id、document.id 查询 events，条件 event.type:blank_state，核对状态变化；stage、visibility 用于检查启动进度和前后台。历史记录可能没有恢复事件，缺失不代表一直白屏。具体格式见[查询说明](queries.md)。

## 使用证据分析

围绕内容消失或应出现的时刻，连接操作、资源、请求、错误和执行记录。这借鉴阿里云的会话事件关联思路；当前 Shaper 数据不等于完整会话回放，缺少的过程需要复现补齐。

- 资源慢或失败：确认内容是否依赖它、是否阻塞显示。与白屏同时发生的无关请求不能成为根因。
- 出现错误：检查它是否中断必要流程，以及错误之后应用是否继续显示。无报错不能排除等待未结束、状态卡住或显示异常。
- 加载已完成：继续解释执行、渲染或状态条件，不把网络正常当成应用正常。
- 随后恢复：寻找恢复前完成的条件，并核对代码依赖。持续空白则寻找最后完成的步骤和无法继续的原因。
- 多次重复：比较版本、设备和触发路径，判断是否同一机制；不要将多个访问的片段拼接成一次过程。

## 形成结论与验证

结论应解释“为什么该条件下没有内容”，而不只是列出报错或慢文件。用对应版本的复现、依赖关系或可关联时序检验最强假设，证据不足则保留候选。

修改后观察原触发条件下内容出现、消失和恢复的过程，并确认正常操作。增加加载提示与失败反馈可以改善体验，但应分别说明底层等待或失败是否解决。线上发生率仍需后续同口径数据验证。

## 方法依据

- [阿里云会话追踪](https://www.alibabacloud.com/help/en/cms/cloudmonitor-2-0/user-session-trajectory)：关联白屏附近的加载、请求和异常，作为调查入口。
- [Sentry Breadcrumbs](https://docs.sentry.io/platforms/javascript/enriching-events/breadcrumbs/)：利用问题发生前的事件理解上下文。以上是方法参考，不代表 Shaper 已提供这些平台的所有数据。
